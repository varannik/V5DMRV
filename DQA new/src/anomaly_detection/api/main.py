from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from contextlib import contextmanager
from contextlib import asynccontextmanager
import time
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel

from ..config.settings import settings
from ..models.schemas import (
    DetectionMethod, SensorData, DetectionResponse, 
    HealthResponse, ErrorResponse, DLDetectionResponse 
)
from ..services.anomaly_service import anomaly_service
from ..utils.logging import setup_logging, get_logger
from ..training.retraining_pipeline import run_retraining_pipeline

# Setup logging
setup_logging()
logger = get_logger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager."""
    # Startup
    logger.info("Starting anomaly detection API")
    anomaly_service.initialize()  
    logger.info("Anomaly detection API started successfully")
    
    yield
    
    # Shutdown
    logger.info("Shutting down anomaly detection API")

# Create FastAPI app
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Production-ready anomaly detection system with multiple detection methods",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# Add middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(GZipMiddleware, minimum_size=1000)

@app.exception_handler(Exception)
def global_exception_handler(request, exc):
    """Global exception handler."""
    logger.error("Unhandled exception", error=str(exc), path=request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "error": "Internal server error",
            "detail": str(exc),
            "timestamp": datetime.now().isoformat()
        }
    )

@app.get("/health", tags=["Health"])
def health_check():
    """Health check endpoint."""
    try:
        system_health = anomaly_service.get_system_health()
        redis_connected = system_health.get("status") == "healthy"
        
        return {
            "status": "healthy" if redis_connected else "degraded",
            "timestamp": datetime.now().isoformat(),
            "version": settings.app_version,
            "redis_connected": redis_connected,
            "system_health": system_health
        }
    except Exception as e:
        logger.error("Health check failed", error=str(e))
        raise HTTPException(status_code=503, detail="Service unhealthy")

@app.get("/api/v1/predictive/rul", tags=["Predictive Maintenance"])
def get_remaining_useful_life(equipment_id: Optional[str] = None):
    """
    Get Remaining Useful Life (RUL) predictions for equipment.
    Uses LSTM forecast to predict equipment failure timeframes.
    """
    try:
        logger.info("RUL prediction requested", equipment_id=equipment_id)
        
        # Get multi-step forecast from DL detector
        forecast_result = anomaly_service.get_multi_step_forecast(n_steps=60)  # 60 minutes ahead
        
        if not forecast_result.get('success'):
            return {
                "success": False,
                "error": forecast_result.get('error', 'Forecast unavailable'),
            }
        
        # Calculate RUL from forecast data
        rul_predictions = []
        forecast_data = forecast_result['forecast_data']
        
        for sensor_name, data in forecast_data.items():
            # If equipment_id filter specified, skip non-matching sensors
            if equipment_id and equipment_id not in sensor_name:
                continue
                
            will_be_anomalous = data.get('will_be_anomalous', False)
            
            if will_be_anomalous:
                # Find first predicted anomaly time
                predicted_values = data.get('predicted_values', [])
                earliest_anomaly_step = None
                
                for idx, _ in enumerate(predicted_values):
                    # Check if this step has anomaly warnings
                    for warning in forecast_result.get('anomaly_warnings', []):
                        if warning['feature'] == sensor_name:
                            if earliest_anomaly_step is None or warning['minutes_ahead'] < earliest_anomaly_step:
                                earliest_anomaly_step = warning['minutes_ahead']
                
                if earliest_anomaly_step:
                    rul_predictions.append({
                        'sensor': sensor_name,
                        'rul_minutes': earliest_anomaly_step,
                        'rul_hours': round(earliest_anomaly_step / 60, 1),
                        'current_value': data['current_value'],
                        'predicted_failure_value': predicted_values[earliest_anomaly_step - 1] if earliest_anomaly_step <= len(predicted_values) else None,
                        'confidence': forecast_result['confidence_scores'][min(earliest_anomaly_step - 1, len(forecast_result['confidence_scores']) - 1)] if forecast_result.get('confidence_scores') else 0.95,
                    })
        
        return {
            "success": True,
            "rul_predictions": rul_predictions,
            "forecast_horizon_minutes": 60,
            "timestamp": datetime.now().isoformat(),
        }
        
    except Exception as e:
        logger.error("RUL prediction failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"RUL prediction failed: {str(e)}")

@app.get("/api/v1/predictive/degradation-trend", tags=["Predictive Maintenance"])
def get_degradation_trend(sensor_name: str, lookback_hours: int = 24):
    """
    Get equipment degradation trend over time.
    Analyzes historical sensor data to identify degradation patterns.
    """
    try:
        logger.info("Degradation trend requested", sensor=sensor_name, lookback_hours=lookback_hours)
        
        # This would typically query historical data from database
        # For now, we'll use the forecast capability
        forecast_result = anomaly_service.get_multi_step_forecast(n_steps=30)
        
        if not forecast_result.get('success'):
            return {
                "success": False,
                "error": "Forecast unavailable for trend analysis"
            }
        
        sensor_data = forecast_result['forecast_data'].get(sensor_name)
        if not sensor_data:
            raise HTTPException(status_code=404, detail=f"Sensor {sensor_name} not found in forecast")
        
        # Calculate trend indicators
        predicted_values = sensor_data.get('predicted_values', [])
        current_value = sensor_data.get('current_value', 0)
        
        # Calculate trend direction
        if len(predicted_values) > 0:
            trend_slope = (predicted_values[-1] - current_value) / len(predicted_values)
            trend_direction = 'increasing' if trend_slope > 0.01 else ('decreasing' if trend_slope < -0.01 else 'stable')
        else:
            trend_slope = 0
            trend_direction = 'unknown'
        
        # Calculate volatility (standard deviation of predictions)
        import numpy as np
        volatility = float(np.std(predicted_values)) if len(predicted_values) > 1 else 0
        
        return {
            "success": True,
            "sensor_name": sensor_name,
            "current_value": current_value,
            "predicted_values": predicted_values[:15],  # First 15 minutes
            "trend_direction": trend_direction,
            "trend_slope": float(trend_slope),
            "volatility": volatility,
            "will_be_anomalous": sensor_data.get('will_be_anomalous', False),
            "timestamp": datetime.now().isoformat(),
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Degradation trend analysis failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"Trend analysis failed: {str(e)}")

@app.post("/detect/heuristic", response_model=DetectionResponse, tags=["Detection"])
def detect_heuristic_anomalies(sensor_data: SensorData):
    """
    Detect anomalies using heuristic method only.
    """
    try:
        logger.info("Processing heuristic detection request", timestamp=sensor_data.timestamp)
        
        heuristic_result = anomaly_service.detect_heuristic_anomalies(sensor_data)
        
        logger.info("Heuristic detection completed", 
                   processing_time=heuristic_result.processing_time_ms)
        
        return heuristic_result
        
    except Exception as e:
        logger.error("Heuristic detection failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"Heuristic detection failed: {str(e)}")

@app.post("/detect/statistical", response_model=DetectionResponse, tags=["Detection"])
def detect_statistical_anomalies(sensor_data: SensorData):
    """
    Detect anomalies using statistical method only.
    """
    try:
        logger.info("Processing statistical detection request", timestamp=sensor_data.timestamp)
        
        statistical_result = anomaly_service.detect_statistical_anomalies(sensor_data)
        
        logger.info("Statistical detection completed", 
                   processing_time=statistical_result.processing_time_ms)
        
        return statistical_result
        
    except Exception as e:
        logger.error("Statistical detection failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"Statistical detection failed: {str(e)}")
    

@app.post("/detect/dl", response_model=DLDetectionResponse, tags=["Detection"])
def detect_dl_anomalies(sensor_data: SensorData) -> DLDetectionResponse:
    """
    Detect anomalies using deep learning method only.
    """
    try:
        logger.info("Processing DL detection request", timestamp=sensor_data.timestamp)
        
        result = anomaly_service.detect_dl_anomalies(sensor_data)
        
        logger.info("DL detection completed", 
                   processing_time=result.processing_time_ms)
        
        return DLDetectionResponse.model_validate(result.model_dump())
        
    except Exception as e:
        logger.error("DL detection failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"DL detection failed: {str(e)}")


@app.get("/forecast", tags=["Forecasting"])
def get_forecast(n_steps: int = 15):
    """
    NEW: Get multi-step forecast for early anomaly warning
    
    Predicts sensor values n_steps ahead (default: 15 minutes) and identifies
    potential anomalies BEFORE they occur, enabling preventive action.
    
    Args:
        n_steps: Number of future time steps to predict (1-30 minutes)
    
    Returns:
        - forecast_data: Predicted values for each sensor
        - anomaly_warnings: List of upcoming anomalies with timing
        - confidence_scores: Prediction confidence for each step
        - early_warning: Boolean indicating if anomalies are predicted
        - earliest_anomaly_minutes: Minutes until first predicted anomaly
    """
    try:
        # Validate n_steps
        if n_steps < 1 or n_steps > 30:
            raise HTTPException(
                status_code=400,
                detail="n_steps must be between 1 and 30 minutes"
            )
        
        logger.info("Generating forecast", n_steps=n_steps)
        
        forecast_result = anomaly_service.get_forecast(n_steps=n_steps)
        
        if not forecast_result.get('success'):
            raise HTTPException(
                status_code=503,
                detail=forecast_result.get('error', 'Forecast generation failed')
            )
        
        logger.info(
            "Forecast generated",
            processing_time=forecast_result.get('processing_time_ms'),
            early_warning=forecast_result.get('early_warning'),
            warnings_count=len(forecast_result.get('anomaly_warnings', []))
        )
        
        # Convert NaN/Inf to None for JSON compatibility and serialize datetime
        import json
        import math
        
        def clean_for_json(obj):
            """Convert NaN/Inf to None and datetime to string"""
            if isinstance(obj, float):
                if math.isnan(obj) or math.isinf(obj):
                    return None
                return obj
            elif isinstance(obj, datetime):
                return obj.isoformat()
            elif isinstance(obj, dict):
                return {k: clean_for_json(v) for k, v in obj.items()}
            elif isinstance(obj, list):
                return [clean_for_json(item) for item in obj]
            return obj
        
        try:
            cleaned_result = clean_for_json(forecast_result)
            # Use standard JSON encoder to ensure everything is serializable
            json_str = json.dumps(cleaned_result, allow_nan=False)
            return JSONResponse(content=json.loads(json_str))
        except Exception as json_err:
            logger.error("JSON serialization failed", error=str(json_err))
            raise HTTPException(status_code=500, detail=f"Forecast serialization failed: {str(json_err)}")
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Forecast endpoint failed", error=str(e))
        raise HTTPException(status_code=500, detail=f"Forecast failed: {str(e)}")


@app.get("/stats", tags=["Monitoring"])
def get_statistics():
    """Get system statistics and performance metrics."""
    try:
        system_health = anomaly_service.get_system_health()
        return {
            "system_health": system_health,
            "config": {
                "window_size": settings.statistical_window_size,
                "min_data_points": 4,
                "redis_prefix": settings.redis_key_prefix
            }
        }
    except Exception as e:
        logger.error("Failed to get statistics", error=str(e))
        raise HTTPException(status_code=500, detail="Failed to get statistics")


# ==================== MLFLOW & RETRAINING ENDPOINTS ====================

class RetrainingRequest(BaseModel):
    """Request model for model retraining"""
    models: Optional[List[str]] = None  # ['heuristic', 'statistical', 'dl'] or None for all
    triggered_by: str = "api_request"
    training_data_path: Optional[str] = None


@app.post("/upload-training-data", tags=["MLflow & Retraining"])
async def upload_training_data(file: UploadFile = File(...)):
    """
    Upload training data CSV for model retraining.
    The file will be saved to the storage directory.
    
    Args:
        file: CSV file with corrected sensor data
    
    Returns:
        Success message and file info
    """
    try:
        from pathlib import Path
        
        # Save directly to training data path where the training scripts expect it
        training_path = Path(settings.training_data_path)
        training_path.mkdir(parents=True, exist_ok=True)
        
        file_path = training_path / "corrected_sensor_data.csv"
        
        # Read and write file
        contents = await file.read()
        with open(file_path, 'wb') as f:
            f.write(contents)
        
        # Count lines for validation
        line_count = len(contents.decode('utf-8').splitlines())
        
        logger.info(f"Training data uploaded: {file_path}", lines=line_count)
        
        return {
            "success": True,
            "message": "Training data uploaded successfully",
            "file_path": str(file_path),
            "lines": line_count,
            "size_bytes": len(contents)
        }
        
    except Exception as e:
        logger.error("Failed to upload training data", error=str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Upload failed: {str(e)}"
        )


@app.post("/retrain", tags=["MLflow & Retraining"])
def trigger_retraining(request: RetrainingRequest, background_tasks: BackgroundTasks):
    """
    Trigger model retraining for specified models (or all models).
    This runs in the background and returns immediately.
    
    Args:
        models: List of models to retrain ['heuristic', 'statistical', 'dl']
                If None, retrains all models
        triggered_by: Identifier for who/what triggered the retraining
        training_data_path: Optional custom path to training data
    
    Returns:
        Status message with task ID
    """
    logger.info(f"Retraining triggered by {request.triggered_by}", models=request.models)
    
    # Validate models
    valid_models = ['heuristic', 'statistical', 'dl']
    if request.models:
        invalid = [m for m in request.models if m not in valid_models]
        if invalid:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid models: {invalid}. Valid options: {valid_models}"
            )
    
    # Run retraining in background
    background_tasks.add_task(
        run_retraining_pipeline,
        models=request.models,
        triggered_by=request.triggered_by,
        training_data_path=request.training_data_path
    )
    
    return {
        "status": "retraining_started",
        "message": f"Model retraining initiated for: {request.models or 'all models'}",
        "triggered_by": request.triggered_by,
        "timestamp": datetime.now().isoformat(),
        "note": "Training is running in the background. Check MLflow UI for progress."
    }


@app.post("/retrain/sync", tags=["MLflow & Retraining"])
def trigger_retraining_sync(request: RetrainingRequest):
    """
    Trigger model retraining synchronously (waits for completion).
    Use this for testing or when you need immediate results.
    
    ⚠️ WARNING: This endpoint may take several minutes to complete!
    
    Returns:
        Complete training results including MLflow run IDs
    """
    logger.info(f"Synchronous retraining triggered by {request.triggered_by}", models=request.models)
    
    try:
        result = run_retraining_pipeline(
            models=request.models,
            triggered_by=request.triggered_by,
            training_data_path=request.training_data_path
        )
        
        logger.info("Retraining completed", success=result['success'])
        
        return result
        
    except Exception as e:
        logger.error("Retraining failed", error=str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Retraining failed: {str(e)}"
        )


@app.get("/mlflow/info", tags=["MLflow & Retraining"])
def get_mlflow_info():
    """
    Get MLflow configuration and connection information.
    
    Returns:
        MLflow tracking URI, experiment name, and connection status
    """
    try:
        import mlflow
        
        mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
        
        # Try to get experiments to test connection
        try:
            experiments = mlflow.search_experiments(max_results=1)
            connected = True
            error = None
        except Exception as e:
            connected = False
            error = str(e)
        
        return {
            "mlflow_tracking_uri": settings.mlflow_tracking_uri,
            "mlflow_experiment_name": settings.mlflow_experiment_name,
            "mlflow_enabled": settings.mlflow_enabled,
            "connected": connected,
            "error": error,
            "ui_url": settings.mlflow_tracking_uri.replace(':5000', ':5000')
        }
    except Exception as e:
        logger.error("Failed to get MLflow info", error=str(e))
        raise HTTPException(status_code=500, detail=f"Failed to get MLflow info: {str(e)}")


@app.get("/mlflow/recent-runs", tags=["MLflow & Retraining"])
def get_recent_mlflow_runs(limit: int = 10):
    """
    Get recent MLflow training runs from the anomaly_detection experiment.
    
    Args:
        limit: Maximum number of runs to return (default 10)
    
    Returns:
        List of recent MLflow runs with their status, metrics, and metadata
    """
    try:
        import mlflow
        import pandas as pd
        from mlflow.entities import ViewType
        
        if not settings.mlflow_enabled:
            return {
                "success": False,
                "error": "MLflow is not enabled",
                "runs": []
            }
        
        mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
        
        # Get the experiment
        experiment = mlflow.get_experiment_by_name(settings.mlflow_experiment_name)
        if not experiment:
            return {
                "success": False,
                "error": f"Experiment '{settings.mlflow_experiment_name}' not found",
                "runs": []
            }
        
        # Search for recent runs
        runs = mlflow.search_runs(
            experiment_ids=[experiment.experiment_id],
            max_results=limit,
            order_by=["start_time DESC"]
        )
        
        # Format runs for response
        formatted_runs = []
        for _, run in runs.iterrows():
            formatted_runs.append({
                "run_id": run.get("run_id"),
                "run_name": run.get("tags.mlflow.runName"),
                "status": run.get("status"),
                "start_time": int(run.get("start_time").timestamp() * 1000) if pd.notna(run.get("start_time")) else None,
                "end_time": int(run.get("end_time").timestamp() * 1000) if pd.notna(run.get("end_time")) else None,
                "metrics": {
                    col.replace("metrics.", ""): run.get(col)
                    for col in run.index if col.startswith("metrics.") and pd.notna(run.get(col))
                },
                "params": {
                    col.replace("params.", ""): run.get(col)
                    for col in run.index if col.startswith("params.") and pd.notna(run.get(col))
                },
                "tags": {
                    col.replace("tags.", ""): run.get(col)
                    for col in run.index if col.startswith("tags.") and pd.notna(run.get(col))
                }
            })
        
        return {
            "success": True,
            "runs": formatted_runs,
            "total": len(formatted_runs)
        }
        
    except Exception as e:
        logger.error("Failed to get recent MLflow runs", error=str(e))
        return {
            "success": False,
            "error": str(e),
            "runs": []
        }


@app.get("/training/status", tags=["MLflow & Retraining"])
def get_training_status():
    """
    Get status of training data and prerequisites for retraining.
    
    Returns:
        Information about available training data and readiness for retraining
    """
    try:
        from pathlib import Path
        
        training_data_dir = Path(settings.training_data_path)
        
        status = {
            "training_data_path": str(training_data_dir),
            "directory_exists": training_data_dir.exists(),
            "files": {},
            "ready_for_retraining": False,
            "min_samples_required": settings.min_samples_for_retraining
        }
        
        if training_data_dir.exists():
            # Check for required files
            required_files = {
                'corrected_sensor_data.csv': 'Data corrections from operators',
                'operator_feedback.csv': 'Operator feedback (accept/reject)'
            }
            
            for filename, description in required_files.items():
                filepath = training_data_dir / filename
                if filepath.exists():
                    import pandas as pd
                    try:
                        df = pd.read_csv(filepath)
                        status['files'][filename] = {
                            'exists': True,
                            'rows': len(df),
                            'description': description
                        }
                    except:
                        status['files'][filename] = {
                            'exists': True,
                            'rows': 0,
                            'description': description,
                            'error': 'Could not read file'
                        }
                else:
                    status['files'][filename] = {
                        'exists': False,
                        'rows': 0,
                        'description': description
                    }
            
            # Check if ready for retraining
            total_samples = sum(
                f.get('rows', 0) 
                for f in status['files'].values() 
                if f.get('exists')
            )
            status['ready_for_retraining'] = total_samples >= settings.min_samples_for_retraining
            status['total_training_samples'] = total_samples
        
        return status
        
    except Exception as e:
        logger.error("Failed to get training status", error=str(e))
        raise HTTPException(status_code=500, detail=f"Failed to get training status: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "src.anomaly_detection.api.main:app",
        host=settings.api_host,
        port=settings.api_port,
        reload=settings.debug
    )