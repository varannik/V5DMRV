"""
Statistical Model Training Script with MLflow Integration
Trains the IQR-based anomaly detection thresholds on corrected data
"""

import json
import mlflow
import numpy as np
import pandas as pd
from pathlib import Path
from typing import Dict, Tuple
from datetime import datetime
import sys

# Add parent directory to path for imports
sys.path.append(str(Path(__file__).parent.parent.parent))
from anomaly_detection.config.settings import settings


class StatisticalThresholdTrainer:
    """Statistical Threshold Trainer with MLflow tracking"""
    
    def __init__(
        self,
        training_data_path: str,
        thresholds_output_path: str,
        iqr_multiplier: float = 1.5,
        min_samples: int = 30
    ):
        self.training_data_path = Path(training_data_path)
        self.thresholds_output_path = Path(thresholds_output_path)
        self.iqr_multiplier = iqr_multiplier
        self.min_samples = min_samples
        self.thresholds = {}
        
    def load_training_data(self) -> pd.DataFrame:
        """Load training data from corrected anomalies"""
        print("📊 Loading training data for statistical model...")
        
        data_file = self.training_data_path / "corrected_sensor_data.csv"
        
        if not data_file.exists():
            raise FileNotFoundError(f"Training data not found: {data_file}")
        
        df = pd.read_csv(data_file)
        print(f"✅ Loaded {len(df)} training samples")
        
        return df
    
    def calculate_iqr_thresholds(self, data: pd.DataFrame) -> Dict:
        """
        Calculate IQR-based thresholds for each sensor
        Returns: {sensor_name: {q1, q3, iqr, lower_bound, upper_bound}}
        """
        print("📐 Calculating IQR thresholds per sensor...")
        
        # Group by sensor name
        sensor_groups = data.groupby('sensor_name')
        
        thresholds = {}
        sensors_processed = 0
        sensors_skipped = 0
        
        for sensor_name, group in sensor_groups:
            # Need enough samples for reliable statistics
            if len(group) < self.min_samples:
                print(f"⚠️  Skipping {sensor_name}: only {len(group)} samples (need {self.min_samples})")
                sensors_skipped += 1
                continue
            
            # Assume sensor value is in 'value' column
            values = group['value'].dropna()
            
            if len(values) < self.min_samples:
                sensors_skipped += 1
                continue
            
            # Calculate IQR
            q1 = values.quantile(0.25)
            q3 = values.quantile(0.75)
            iqr = q3 - q1
            
            lower_bound = q1 - (self.iqr_multiplier * iqr)
            upper_bound = q3 + (self.iqr_multiplier * iqr)
            
            thresholds[sensor_name] = {
                'q1': float(q1),
                'q3': float(q3),
                'iqr': float(iqr),
                'lower_bound': float(lower_bound),
                'upper_bound': float(upper_bound),
                'mean': float(values.mean()),
                'std': float(values.std()),
                'median': float(values.median()),
                'samples_used': len(values)
            }
            
            sensors_processed += 1
        
        print(f"✅ Calculated thresholds for {sensors_processed} sensors")
        if sensors_skipped > 0:
            print(f"⚠️  Skipped {sensors_skipped} sensors (insufficient data)")
        
        self.thresholds = thresholds
        return thresholds
    
    def validate_thresholds(self, data: pd.DataFrame) -> Dict:
        """Validate thresholds against training data"""
        print("✅ Validating thresholds...")
        
        validation_metrics = {
            'total_samples': 0,
            'anomalies_detected': 0,
            'false_positive_rate': 0.0,
            'sensors_evaluated': 0
        }
        
        for sensor_name, group in data.groupby('sensor_name'):
            if sensor_name not in self.thresholds:
                continue
            
            thresh = self.thresholds[sensor_name]
            values = group['value'].dropna()
            
            # Count anomalies
            anomalies = (
                (values < thresh['lower_bound']) | 
                (values > thresh['upper_bound'])
            ).sum()
            
            validation_metrics['total_samples'] += len(values)
            validation_metrics['anomalies_detected'] += anomalies
            validation_metrics['sensors_evaluated'] += 1
        
        if validation_metrics['total_samples'] > 0:
            validation_metrics['false_positive_rate'] = (
                validation_metrics['anomalies_detected'] / 
                validation_metrics['total_samples']
            )
        
        print(f"   Total samples: {validation_metrics['total_samples']}")
        print(f"   Anomalies detected: {validation_metrics['anomalies_detected']}")
        print(f"   False positive rate: {validation_metrics['false_positive_rate']:.2%}")
        
        return validation_metrics
    
    def save_thresholds(self):
        """Save thresholds to JSON file"""
        print("💾 Saving statistical thresholds...")
        
        self.thresholds_output_path.parent.mkdir(parents=True, exist_ok=True)
        
        output_file = self.thresholds_output_path / "statistical_thresholds.json"
        
        with open(output_file, 'w') as f:
            json.dump(self.thresholds, f, indent=2)
        
        print(f"✅ Thresholds saved to {output_file}")
        
        return str(output_file)


def train_statistical_with_mlflow(
    training_data_path: str = None,
    thresholds_output_path: str = None,
    hyperparameters: Dict = None
):
    """
    Main training function with MLflow tracking
    """
    # Use defaults from settings if not provided
    training_data_path = training_data_path or settings.training_data_path
    thresholds_output_path = thresholds_output_path or Path(settings.thresholds_path).parent
    
    hyperparameters = hyperparameters or {
        'iqr_multiplier': 1.5,
        'min_samples': 30,
        'window_size': settings.statistical_window_size
    }
    
    # Initialize MLflow
    if settings.mlflow_enabled:
        mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
        mlflow.set_experiment(settings.mlflow_experiment_name)
    
    # Start MLflow run
    with mlflow.start_run(run_name=f"statistical_training_{datetime.now().strftime('%Y%m%d_%H%M%S')}"):
        
        # Log hyperparameters
        mlflow.log_params(hyperparameters)
        mlflow.log_param("model_type", "Statistical_IQR")
        
        # Initialize trainer
        trainer = StatisticalThresholdTrainer(
            training_data_path=training_data_path,
            thresholds_output_path=thresholds_output_path,
            iqr_multiplier=hyperparameters['iqr_multiplier'],
            min_samples=hyperparameters['min_samples']
        )
        
        # Load data
        data = trainer.load_training_data()
        mlflow.log_param("training_samples", len(data))
        mlflow.log_param("unique_sensors", data['sensor_name'].nunique())
        
        # Calculate thresholds
        thresholds = trainer.calculate_iqr_thresholds(data)
        mlflow.log_param("sensors_with_thresholds", len(thresholds))
        
        # Validate thresholds
        validation_metrics = trainer.validate_thresholds(data)
        mlflow.log_metrics({
            'total_samples': validation_metrics['total_samples'],
            'anomalies_detected': validation_metrics['anomalies_detected'],
            'false_positive_rate': validation_metrics['false_positive_rate']
        })
        
        # Save thresholds
        output_file = trainer.save_thresholds()
        
        # Log artifacts to MLflow
        mlflow.log_artifact(output_file, artifact_path="thresholds")
        
        # Get MLflow run info
        run = mlflow.active_run()
        run_id = run.info.run_id
        
        print(f"\n✅ Statistical model training completed successfully!")
        print(f"📊 MLflow Run ID: {run_id}")
        print(f"🔗 MLflow UI: {settings.mlflow_tracking_uri}")
        
        return {
            'success': True,
            'run_id': run_id,
            'metrics': validation_metrics,
            'thresholds_path': output_file,
            'sensors_count': len(thresholds)
        }


if __name__ == "__main__":
    result = train_statistical_with_mlflow()
    print(json.dumps(result, indent=2))

