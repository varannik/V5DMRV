import redis
import json
import numpy as np
import torch
import torch.nn as nn
from pathlib import Path
from typing import Dict, Any, List
import joblib

from ..models.schemas import SensorData, DLAnomalyResult


# ======================================
# LSTM Model
# ======================================
class LSTMPredictor(nn.Module):
    def __init__(self, n_features, hidden_size=64, num_layers=2):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=n_features,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True
        )
        self.fc = nn.Linear(hidden_size, n_features)

    def forward(self, x):
        """
        Forward pass for prediction.
        Input shape: (batch, window_size, n_features)
        Output shape: (batch, n_features) -> prediction of next time step
        """
        _, (h_n, _) = self.lstm(x)
        out = self.fc(h_n[-1])
        return out


# ======================================
# Deep Learning Anomaly Detector
# ======================================
class DLAnomalyDetector:
    def __init__(self,
                 model_path: str,
                 window_size: int,
                 redis_host: str,
                 redis_port: int,
                 redis_db: int,
                 key_prefix: str):

        self.model_path = Path(model_path)
        self.window_size = window_size
        self.key_prefix = key_prefix
        self.redis_client = redis.Redis(
            host=redis_host, port=redis_port, db=redis_db, decode_responses=False
        )

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self._load_models()

    def _load_models(self):
        try:
            # Load scaler, thresholds, and features
            self.scaler = joblib.load(self.model_path / "scaler.pkl")
            self.thresholds = joblib.load(self.model_path / "threshold.pkl")
            with open(self.model_path / "features.json", "r") as f:
                self.features = json.load(f)

            # Load trained model weights
            self.model = LSTMPredictor(n_features=len(self.features)).to(self.device)
            self.model.load_state_dict(
                torch.load(self.model_path / "lstm.pkl", map_location=self.device)
            )
            self.model.eval()

            print(f"✅ DL model & artifacts loaded from {self.model_path}")
        except Exception as e:
            raise RuntimeError(f"Error loading DL artifacts: {e}")

    def _get_buffer_key(self) -> str:
        """One Redis buffer for all features (multivariate)."""
        return f"{self.key_prefix}:dl:buffer"

    def _update_buffer(self, scaled_point: List[float]):
        """Add new point to Redis buffer."""
        buffer_key = self._get_buffer_key()
        point_json = json.dumps(scaled_point)

        pipe = self.redis_client.pipeline()
        pipe.rpush(buffer_key, point_json)
        pipe.ltrim(buffer_key, -self.window_size, -1)
        pipe.execute()

    def _get_buffer(self) -> List[List[float]]:
        buffer_key = self._get_buffer_key()
        data_json_list = self.redis_client.lrange(buffer_key, 0, -1)
        return [json.loads(x) for x in data_json_list]

    def evaluate_anomaly(self, record: SensorData) -> Dict[str, DLAnomalyResult]:
        """
        Evaluate anomaly per feature using DL model.
        Now includes multi-step forecasting for early warning!
        """
        sensor_data = record.data

        # Validate features
        missing = [f for f in self.features if f not in sensor_data]
        if missing:
            raise ValueError(f"Missing required features: {missing}")

        # Scale input
        new_point = [float(sensor_data[f]) for f in self.features]
        new_point_scaled = self.scaler.transform([new_point])[0]

        buffer = self._get_buffer()
        if len(buffer) < self.window_size:
            # Add new point but still warming up
            self._update_buffer(new_point_scaled.tolist())
            return {
                f: DLAnomalyResult(value=sensor_data[f], status="WarmingUp")
                for f in self.features
            }

        # ---- ONE-STEP PREDICTION (current behavior) ----
        seq = np.array(buffer, dtype=np.float32).reshape(1, self.window_size, len(self.features))
        seq = torch.tensor(seq).to(self.device)

        with torch.no_grad():
            pred = self.model(seq).cpu().numpy()[0]

        # Now append the new point
        self._update_buffer(new_point_scaled.tolist())

        # Compare prediction vs. actual new point
        errors = (pred - new_point_scaled) ** 2
        flags = errors > self.thresholds

        results = {}
        for i, feat in enumerate(self.features):
            status = "Anomaly" if flags[i] else "Normal"
            results[feat] = DLAnomalyResult(
                value=sensor_data[feat],
                status=status
            )

        return results
    
    def forecast_multi_step(self, n_steps: int = 15) -> Dict[str, Any]:
        """
        NEW: Multi-step forecasting to predict n_steps ahead.
        Returns predicted values and anomaly likelihood for future time steps.
        
        Args:
            n_steps: Number of future time steps to predict (default: 15 minutes)
        
        Returns:
            {
                'forecast': List of predicted values for each feature,
                'timestamps': Predicted timestamps,
                'anomaly_warnings': List of upcoming anomalies with timing,
                'confidence': Confidence scores for each prediction
            }
        """
        buffer = self._get_buffer()
        
        if len(buffer) < self.window_size:
            return {
                'success': False,
                'error': 'Model still warming up',
                'required_points': self.window_size - len(buffer)
            }
        
        # Start with current buffer
        current_window = np.array(buffer, dtype=np.float32)
        predictions = []
        anomaly_flags_list = []
        
        # Recursive multi-step prediction
        with torch.no_grad():
            for step in range(n_steps):
                # Reshape for model input
                seq = current_window.reshape(1, self.window_size, len(self.features))
                seq_tensor = torch.tensor(seq).to(self.device)
                
                # Predict next step
                pred = self.model(seq_tensor).cpu().numpy()[0]
                predictions.append(pred.copy())
                
                # Check if predicted point will be anomalous
                errors = (pred - buffer[-1]) ** 2  # Compare to last known point
                anomaly_flags = errors > self.thresholds
                anomaly_flags_list.append(anomaly_flags)
                
                # Update window for next prediction (slide window + add prediction)
                current_window = np.vstack([current_window[1:], pred])
        
        # Convert predictions back to original scale
        predictions_original = self.scaler.inverse_transform(predictions)
        
        # Handle NaN predictions - use last known value or linear interpolation
        for i in range(len(predictions_original)):
            for j in range(len(predictions_original[i])):
                if np.isnan(predictions_original[i][j]) or np.isinf(predictions_original[i][j]):
                    # Use last known value from buffer
                    last_known = self.scaler.inverse_transform([buffer[-1]])[0][j]
                    predictions_original[i][j] = last_known
        
        # Generate anomaly warnings
        anomaly_warnings = []
        for step_idx, flags in enumerate(anomaly_flags_list):
            for feat_idx, is_anomaly in enumerate(flags):
                if is_anomaly:
                    feature_name = self.features[feat_idx]
                    predicted_value = predictions_original[step_idx][feat_idx]
                    
                    anomaly_warnings.append({
                        'feature': feature_name,
                        'predicted_value': float(predicted_value),
                        'minutes_ahead': step_idx + 1,
                        'severity': 'high' if errors[feat_idx] > self.thresholds[feat_idx] * 2 else 'medium',
                        'timestamp_offset': f'+{step_idx + 1}min'
                    })
        
        # Calculate confidence (decreases with prediction horizon)
        confidence_scores = [1.0 - (i * 0.05) for i in range(n_steps)]  # 95%, 90%, 85%...
        
        # Format forecast data
        forecast_data = {}
        for feat_idx, feature_name in enumerate(self.features):
            forecast_data[feature_name] = {
                'predicted_values': [float(pred[feat_idx]) for pred in predictions_original],
                'current_value': float(self.scaler.inverse_transform([buffer[-1]])[0][feat_idx]),
                'will_be_anomalous': any(flags[feat_idx] for flags in anomaly_flags_list)
            }
        
        return {
            'success': True,
            'forecast_horizon': n_steps,
            'forecast_data': forecast_data,
            'anomaly_warnings': anomaly_warnings,
            'confidence_scores': confidence_scores,
            'early_warning': len(anomaly_warnings) > 0,
            'earliest_anomaly_minutes': min([w['minutes_ahead'] for w in anomaly_warnings]) if anomaly_warnings else None
        }

    def clear_buffer(self):
        self.redis_client.delete(self._get_buffer_key())

    def get_system_health(self) -> Dict[str, Any]:
        """Report buffer health and warm-up state."""
        buffer_key = self._get_buffer_key()
        buffer_length = self.redis_client.llen(buffer_key)

        return {
            "features": self.features,
            "buffer_length": int(buffer_length),
            "warmed_up": buffer_length >= self.window_size,
            "required_points": max(0, self.window_size - buffer_length)
        }
