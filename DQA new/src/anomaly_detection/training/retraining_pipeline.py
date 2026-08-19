"""
Retraining Pipeline Orchestrator
Coordinates the retraining of all 3 anomaly detection models
"""

import json
import mlflow
from pathlib import Path
from typing import Dict, List, Optional
from datetime import datetime
import sys

# Add parent directory to path for imports
sys.path.append(str(Path(__file__).parent.parent.parent))
from anomaly_detection.config.settings import settings
from anomaly_detection.training.train_lstm import train_lstm_with_mlflow
from anomaly_detection.training.train_statistical import train_statistical_with_mlflow
from anomaly_detection.training.train_heuristic import train_heuristic_with_mlflow


class RetrainingPipeline:
    """
    Orchestrates the retraining of all 3 anomaly detection models:
    1. Heuristic (Threshold-based)
    2. Statistical (IQR-based)
    3. Deep Learning (LSTM)
    """
    
    def __init__(
        self,
        models_to_train: List[str] = None,
        training_data_path: str = None,
        triggered_by: str = "system"
    ):
        """
        Args:
            models_to_train: List of models to train ['heuristic', 'statistical', 'dl']
                           If None, trains all models
            training_data_path: Path to training data
            triggered_by: Who/what triggered the retraining (for tracking)
        """
        self.models_to_train = models_to_train or ['heuristic', 'statistical', 'dl']
        self.training_data_path = training_data_path or settings.training_data_path
        self.triggered_by = triggered_by
        self.results = {}
        
    def check_prerequisites(self) -> Dict:
        """
        Check if prerequisites for training are met
        Returns: {ready: bool, issues: List[str]}
        """
        print("🔍 Checking retraining prerequisites...")
        
        issues = []
        
        # Check if training data exists
        training_data_dir = Path(self.training_data_path)
        
        if not training_data_dir.exists():
            issues.append(f"Training data directory not found: {training_data_dir}")
        else:
            # Check for required data files
            required_files = {
                'corrected_sensor_data.csv': ['statistical', 'dl'],
                'operator_feedback.csv': ['heuristic']
            }
            
            for file, models in required_files.items():
                file_path = training_data_dir / file
                if not file_path.exists():
                    affected_models = [m for m in models if m in self.models_to_train]
                    if affected_models:
                        issues.append(f"Missing {file} (needed for {', '.join(affected_models)})")
        
        # Check MLflow connection
        if settings.mlflow_enabled:
            try:
                mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
                # Try to get experiments to test connection
                mlflow.search_experiments()
            except Exception as e:
                issues.append(f"MLflow connection error: {e}")
        
        ready = len(issues) == 0
        
        if ready:
            print("✅ All prerequisites met")
        else:
            print(f"❌ Found {len(issues)} issue(s):")
            for issue in issues:
                print(f"   - {issue}")
        
        return {
            'ready': ready,
            'issues': issues
        }
    
    def train_heuristic_model(self) -> Dict:
        """Train the heuristic (threshold-based) model"""
        print("\n" + "="*60)
        print("🎯 TRAINING HEURISTIC MODEL")
        print("="*60)
        
        try:
            result = train_heuristic_with_mlflow(
                training_data_path=self.training_data_path
            )
            result['model'] = 'heuristic'
            result['trained_at'] = datetime.now().isoformat()
            return result
        except Exception as e:
            print(f"❌ Heuristic model training failed: {e}")
            return {
                'model': 'heuristic',
                'success': False,
                'error': str(e),
                'trained_at': datetime.now().isoformat()
            }
    
    def train_statistical_model(self) -> Dict:
        """Train the statistical (IQR-based) model"""
        print("\n" + "="*60)
        print("📊 TRAINING STATISTICAL MODEL")
        print("="*60)
        
        try:
            result = train_statistical_with_mlflow(
                training_data_path=self.training_data_path
            )
            result['model'] = 'statistical'
            result['trained_at'] = datetime.now().isoformat()
            return result
        except Exception as e:
            print(f"❌ Statistical model training failed: {e}")
            return {
                'model': 'statistical',
                'success': False,
                'error': str(e),
                'trained_at': datetime.now().isoformat()
            }
    
    def train_dl_model(self) -> Dict:
        """Train the deep learning (LSTM) model"""
        print("\n" + "="*60)
        print("🧠 TRAINING DEEP LEARNING MODEL (LSTM)")
        print("="*60)
        
        try:
            result = train_lstm_with_mlflow(
                training_data_path=self.training_data_path
            )
            result['model'] = 'dl'
            result['trained_at'] = datetime.now().isoformat()
            return result
        except Exception as e:
            print(f"❌ Deep learning model training failed: {e}")
            return {
                'model': 'dl',
                'success': False,
                'error': str(e),
                'trained_at': datetime.now().isoformat()
            }
    
    def run_pipeline(self) -> Dict:
        """
        Execute the complete retraining pipeline
        Returns: {
            success: bool,
            results: {heuristic: {...}, statistical: {...}, dl: {...}},
            summary: {...}
        }
        """
        print("\n" + "="*60)
        print("🚀 STARTING RETRAINING PIPELINE")
        print("="*60)
        print(f"Models to train: {', '.join(self.models_to_train)}")
        print(f"Triggered by: {self.triggered_by}")
        print(f"Training data: {self.training_data_path}")
        print(f"MLflow tracking: {settings.mlflow_tracking_uri}")
        print("="*60 + "\n")
        
        # Check prerequisites
        prereq_check = self.check_prerequisites()
        if not prereq_check['ready']:
            return {
                'success': False,
                'error': 'Prerequisites not met',
                'issues': prereq_check['issues'],
                'results': {}
            }
        
        # Train each model
        self.results = {}
        
        if 'heuristic' in self.models_to_train:
            self.results['heuristic'] = self.train_heuristic_model()
        
        if 'statistical' in self.models_to_train:
            self.results['statistical'] = self.train_statistical_model()
        
        if 'dl' in self.models_to_train:
            self.results['dl'] = self.train_dl_model()
        
        # Generate summary
        summary = self.generate_summary()
        
        print("\n" + "="*60)
        print("📋 RETRAINING PIPELINE SUMMARY")
        print("="*60)
        print(f"Total models trained: {summary['total_models']}")
        print(f"Successful: {summary['successful_models']}")
        print(f"Failed: {summary['failed_models']}")
        
        if summary['mlflow_runs']:
            print(f"\n📊 MLflow Run IDs:")
            for model, run_id in summary['mlflow_runs'].items():
                print(f"   {model}: {run_id}")
        
        print("\n" + "="*60 + "\n")
        
        return {
            'success': summary['failed_models'] == 0,
            'results': self.results,
            'summary': summary,
            'triggered_by': self.triggered_by,
            'completed_at': datetime.now().isoformat()
        }
    
    def generate_summary(self) -> Dict:
        """Generate summary of training results"""
        total_models = len(self.results)
        successful_models = sum(1 for r in self.results.values() if r.get('success', False))
        failed_models = total_models - successful_models
        
        mlflow_runs = {}
        for model_name, result in self.results.items():
            if result.get('success') and 'run_id' in result:
                mlflow_runs[model_name] = result['run_id']
        
        return {
            'total_models': total_models,
            'successful_models': successful_models,
            'failed_models': failed_models,
            'mlflow_runs': mlflow_runs,
            'models_trained': list(self.results.keys())
        }


def run_retraining_pipeline(
    models: List[str] = None,
    triggered_by: str = "system",
    training_data_path: str = None
) -> Dict:
    """
    Main entry point for retraining pipeline
    
    Args:
        models: List of models to train ['heuristic', 'statistical', 'dl']
        triggered_by: Who/what triggered the retraining
        training_data_path: Optional custom training data path
    
    Returns:
        Dictionary with training results
    """
    pipeline = RetrainingPipeline(
        models_to_train=models,
        training_data_path=training_data_path,
        triggered_by=triggered_by
    )
    
    return pipeline.run_pipeline()


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description='Run anomaly detection model retraining')
    parser.add_argument(
        '--models',
        nargs='+',
        choices=['heuristic', 'statistical', 'dl'],
        default=['heuristic', 'statistical', 'dl'],
        help='Models to train (default: all)'
    )
    parser.add_argument(
        '--triggered-by',
        default='manual',
        help='Who/what triggered the retraining'
    )
    parser.add_argument(
        '--training-data-path',
        help='Path to training data'
    )
    
    args = parser.parse_args()
    
    result = run_retraining_pipeline(
        models=args.models,
        triggered_by=args.triggered_by,
        training_data_path=args.training_data_path
    )
    
    print("\n" + "="*60)
    print("📄 FINAL RESULTS (JSON)")
    print("="*60)
    print(json.dumps(result, indent=2))
    
    # Exit with appropriate code
    exit(0 if result['success'] else 1)

