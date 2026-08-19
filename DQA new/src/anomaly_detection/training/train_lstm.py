"""
LSTM Model Training Script with MLflow Integration
Trains the LSTM anomaly detection model on corrected data
"""

import json
import joblib
import mlflow
import mlflow.pytorch
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from pathlib import Path
from typing import Dict, List, Tuple
from datetime import datetime
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch.utils.data import Dataset, DataLoader
import sys
import os

# Add parent directory to path for imports
sys.path.append(str(Path(__file__).parent.parent.parent))
from anomaly_detection.core.DLAnomalyDetector import LSTMPredictor
from anomaly_detection.config.settings import settings


class TimeSeriesDataset(Dataset):
    """PyTorch Dataset for time series anomaly detection"""
    
    def __init__(self, sequences: np.ndarray, targets: np.ndarray):
        self.sequences = torch.FloatTensor(sequences)
        self.targets = torch.FloatTensor(targets)
    
    def __len__(self):
        return len(self.sequences)
    
    def __getitem__(self, idx):
        return self.sequences[idx], self.targets[idx]


class LSTMTrainer:
    """LSTM Model Trainer with MLflow tracking"""
    
    def __init__(
        self,
        training_data_path: str,
        model_output_path: str,
        window_size: int = 60,
        hidden_size: int = 64,
        num_layers: int = 2,
        learning_rate: float = 0.001,
        batch_size: int = 32,
        num_epochs: int = 50,
        device: str = None
    ):
        self.training_data_path = Path(training_data_path)
        self.model_output_path = Path(model_output_path)
        self.window_size = window_size
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        self.learning_rate = learning_rate
        self.batch_size = batch_size
        self.num_epochs = num_epochs
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        
        self.scaler = StandardScaler()
        self.model = None
        self.features = []
        
    def load_training_data(self) -> pd.DataFrame:
        """Load training data from corrected anomalies"""
        print("📊 Loading training data...")
        
        # Load from CSV (populated by Laravel's data correction submissions)
        data_file = self.training_data_path / "corrected_sensor_data.csv"
        
        if not data_file.exists():
            raise FileNotFoundError(f"Training data not found: {data_file}")
        
        df = pd.DataFrame(pd.read_csv(data_file))
        print(f"✅ Loaded {len(df)} training samples")
        
        return df
    
    def prepare_sequences(
        self, 
        data: pd.DataFrame
    ) -> Tuple[np.ndarray, np.ndarray, List[str]]:
        """
        Prepare time series sequences for LSTM training
        Returns: (X_sequences, y_targets, feature_names)
        """
        print("🔧 Preparing time series sequences...")
        
        # Extract sensor features (exclude timestamp, sensor_name, and text columns)
        # For LSTM, we need multivariate data (multiple sensors over time)
        # The data should be in wide format with one column per sensor
        exclude_cols = [
            'timestamp', 'sensor_name', 'id', 'created_at', 'updated_at',
            'correction_type', 'correction_reason', 'original_value'
        ]
        feature_cols = [col for col in data.columns if col not in exclude_cols]
        
        # If we have 'value' and 'corrected_value', prefer 'corrected_value'
        if 'corrected_value' in feature_cols and 'value' in feature_cols:
            feature_cols = [col for col in feature_cols if col != 'value']
        
        # Check if we have enough features for LSTM
        if len(feature_cols) < 1:
            raise ValueError(
                "No numeric features found for LSTM training. "
                "Data should be in wide format with sensor columns."
            )
        
        # For long format data (one sensor per row), we need to pivot to wide format
        # Check if data is in long format (has sensor_name column with repeated timestamps)
        if 'sensor_name' in data.columns:
            print("⚠️  Data appears to be in long format. Pivoting to wide format...")
            # Pivot: rows=timestamp, columns=sensor_name, values=corrected_value (or value)
            value_col = 'corrected_value' if 'corrected_value' in data.columns else 'value'
            if value_col not in data.columns:
                raise ValueError(f"Expected '{value_col}' column for pivoting")
            
            # Create pivot table
            pivot_data = data.pivot_table(
                index='timestamp',
                columns='sensor_name',
                values=value_col,
                aggfunc='mean'  # Average if multiple readings at same time
            )
            
            # Update feature columns to be the sensor names
            self.features = list(pivot_data.columns)
            sensor_values = pivot_data.values
            
            print(f"✅ Pivoted to wide format: {len(self.features)} sensors, {len(pivot_data)} timestamps")
        else:
            # Already in wide format
            self.features = feature_cols
            sensor_values = data[feature_cols].values
        
        # Final check: need at least 2 sensors for meaningful LSTM
        if len(self.features) < 2:
            raise ValueError(
                f"LSTM requires at least 2 sensors for multivariate analysis. "
                f"Found only {len(self.features)} sensor(s): {self.features}. "
                f"Please add corrections for more sensors or use statistical/heuristic models instead."
            )
        
        # Scale the data
        scaled_values = self.scaler.fit_transform(sensor_values)
        
        # Create sequences
        sequences = []
        targets = []
        
        for i in range(len(scaled_values) - self.window_size):
            seq = scaled_values[i:i + self.window_size]
            target = scaled_values[i + self.window_size]
            sequences.append(seq)
            targets.append(target)
        
        X = np.array(sequences)
        y = np.array(targets)
        
        print(f"✅ Created {len(X)} sequences")
        print(f"   Sequence shape: {X.shape}")
        print(f"   Target shape: {y.shape}")
        
        return X, y, self.features
    
    def train(self, X_train: np.ndarray, y_train: np.ndarray, 
              X_val: np.ndarray, y_val: np.ndarray) -> Dict:
        """Train the LSTM model"""
        print(f"🚀 Training LSTM model on {self.device}...")
        
        # Create datasets and dataloaders
        train_dataset = TimeSeriesDataset(X_train, y_train)
        val_dataset = TimeSeriesDataset(X_val, y_val)
        
        train_loader = DataLoader(train_dataset, batch_size=self.batch_size, shuffle=True)
        val_loader = DataLoader(val_dataset, batch_size=self.batch_size, shuffle=False)
        
        # Initialize model
        n_features = X_train.shape[2]
        self.model = LSTMPredictor(
            n_features=n_features,
            hidden_size=self.hidden_size,
            num_layers=self.num_layers
        ).to(self.device)
        
        # Loss and optimizer
        criterion = nn.MSELoss()
        optimizer = torch.optim.Adam(self.model.parameters(), lr=self.learning_rate)
        
        # Training history
        train_losses = []
        val_losses = []
        best_val_loss = float('inf')
        best_model_state = self.model.state_dict().copy()  # Initialize with current state
        
        # Training loop
        for epoch in range(self.num_epochs):
            # Training phase
            self.model.train()
            train_loss = 0.0
            
            for sequences, targets in train_loader:
                sequences = sequences.to(self.device)
                targets = targets.to(self.device)
                
                optimizer.zero_grad()
                outputs = self.model(sequences)
                loss = criterion(outputs, targets)
                loss.backward()
                optimizer.step()
                
                train_loss += loss.item()
            
            train_loss /= len(train_loader)
            train_losses.append(train_loss)
            
            # Validation phase
            self.model.eval()
            val_loss = 0.0
            
            with torch.no_grad():
                for sequences, targets in val_loader:
                    sequences = sequences.to(self.device)
                    targets = targets.to(self.device)
                    
                    outputs = self.model(sequences)
                    loss = criterion(outputs, targets)
                    val_loss += loss.item()
            
            val_loss /= len(val_loader)
            val_losses.append(val_loss)
            
            # Log metrics to MLflow
            mlflow.log_metrics({
                'train_loss': train_loss,
                'val_loss': val_loss
            }, step=epoch)
            
            # Save best model
            if val_loss < best_val_loss:
                best_val_loss = val_loss
                best_model_state = self.model.state_dict().copy()
            
            if (epoch + 1) % 10 == 0:
                print(f"Epoch [{epoch+1}/{self.num_epochs}] "
                      f"Train Loss: {train_loss:.6f}, Val Loss: {val_loss:.6f}")
        
        # Load best model
        self.model.load_state_dict(best_model_state)
        
        print(f"✅ Training completed! Best validation loss: {best_val_loss:.6f}")
        
        return {
            'train_losses': train_losses,
            'val_losses': val_losses,
            'best_val_loss': best_val_loss,
            'final_train_loss': train_losses[-1],
            'final_val_loss': val_losses[-1]
        }
    
    def calculate_thresholds(self, X_val: np.ndarray, y_val: np.ndarray) -> np.ndarray:
        """Calculate anomaly detection thresholds from validation set"""
        print("📐 Calculating anomaly thresholds...")
        
        self.model.eval()
        val_dataset = TimeSeriesDataset(X_val, y_val)
        val_loader = DataLoader(val_dataset, batch_size=self.batch_size, shuffle=False)
        
        all_errors = []
        
        with torch.no_grad():
            for sequences, targets in val_loader:
                sequences = sequences.to(self.device)
                targets = targets.to(self.device)
                
                outputs = self.model(sequences)
                errors = ((outputs - targets) ** 2).cpu().numpy()
                all_errors.append(errors)
        
        all_errors = np.vstack(all_errors)
        
        # Use 99th percentile as threshold
        thresholds = np.percentile(all_errors, 99, axis=0)
        
        print(f"✅ Calculated thresholds for {len(thresholds)} features")
        
        return thresholds
    
    def save_artifacts(self, thresholds: np.ndarray):
        """Save model and artifacts"""
        print("💾 Saving model artifacts...")
        
        self.model_output_path.mkdir(parents=True, exist_ok=True)
        
        # Save model state dict
        model_path = self.model_output_path / "lstm.pkl"
        torch.save(self.model.state_dict(), model_path)
        
        # Save scaler
        scaler_path = self.model_output_path / "scaler.pkl"
        joblib.dump(self.scaler, scaler_path)
        
        # Save thresholds
        threshold_path = self.model_output_path / "threshold.pkl"
        joblib.dump(thresholds, threshold_path)
        
        # Save feature names
        features_path = self.model_output_path / "features.json"
        with open(features_path, 'w') as f:
            json.dump(self.features, f, indent=2)
        
        print(f"✅ Model artifacts saved to {self.model_output_path}")
        
        return {
            'model_path': str(model_path),
            'scaler_path': str(scaler_path),
            'threshold_path': str(threshold_path),
            'features_path': str(features_path)
        }


def train_lstm_with_mlflow(
    training_data_path: str = None,
    model_output_path: str = None,
    hyperparameters: Dict = None
):
    """
    Main training function with MLflow tracking
    """
    # Use defaults from settings if not provided
    training_data_path = training_data_path or settings.training_data_path
    model_output_path = model_output_path or settings.dl_model_path
    
    hyperparameters = hyperparameters or {
        'window_size': settings.dl_window_size,
        'hidden_size': 64,
        'num_layers': 2,
        'learning_rate': 0.001,
        'batch_size': 32,
        'num_epochs': 50
    }
    
    # Initialize MLflow
    if settings.mlflow_enabled:
        mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
        mlflow.set_experiment(settings.mlflow_experiment_name)
    
    # Start MLflow run
    with mlflow.start_run(run_name=f"lstm_training_{datetime.now().strftime('%Y%m%d_%H%M%S')}"):
        
        # Log hyperparameters
        mlflow.log_params(hyperparameters)
        mlflow.log_param("model_type", "LSTM")
        mlflow.log_param("device", "cuda" if torch.cuda.is_available() else "cpu")
        
        # Initialize trainer
        trainer = LSTMTrainer(
            training_data_path=training_data_path,
            model_output_path=model_output_path,
            **hyperparameters
        )
        
        # Load and prepare data
        data = trainer.load_training_data()
        mlflow.log_param("training_samples", len(data))
        
        X, y, features = trainer.prepare_sequences(data)
        mlflow.log_param("n_features", len(features))
        mlflow.log_param("n_sequences", len(X))
        
        # Split data
        X_train, X_val, y_train, y_val = train_test_split(
            X, y, test_size=0.2, random_state=42
        )
        
        mlflow.log_param("train_samples", len(X_train))
        mlflow.log_param("val_samples", len(X_val))
        
        # Train model
        training_metrics = trainer.train(X_train, y_train, X_val, y_val)
        
        # Log final metrics
        mlflow.log_metrics({
            'final_train_loss': training_metrics['final_train_loss'],
            'final_val_loss': training_metrics['final_val_loss'],
            'best_val_loss': training_metrics['best_val_loss']
        })
        
        # Calculate thresholds
        thresholds = trainer.calculate_thresholds(X_val, y_val)
        mlflow.log_metric("mean_threshold", float(np.mean(thresholds)))
        
        # Save artifacts
        artifact_paths = trainer.save_artifacts(thresholds)
        
        # Log artifacts to MLflow
        mlflow.log_artifacts(str(trainer.model_output_path), artifact_path="model")
        
        # Log PyTorch model (optional - may fail due to MLflow version mismatch)
        try:
            mlflow.pytorch.log_model(trainer.model, "pytorch_model")
            print("✅ PyTorch model logged to MLflow")
        except Exception as e:
            print(f"⚠️  PyTorch model logging skipped (MLflow version mismatch): {e}")
            print("   Model artifacts are still saved and available for inference")
        
        # Get MLflow run info
        run = mlflow.active_run()
        run_id = run.info.run_id
        
        print(f"\n✅ Training completed successfully!")
        print(f"📊 MLflow Run ID: {run_id}")
        print(f"🔗 MLflow UI: {settings.mlflow_tracking_uri}")
        
        return {
            'success': True,
            'run_id': run_id,
            'metrics': training_metrics,
            'artifact_paths': artifact_paths,
            'model_path': model_output_path
        }


if __name__ == "__main__":
    result = train_lstm_with_mlflow()
    print(json.dumps(result, indent=2))

