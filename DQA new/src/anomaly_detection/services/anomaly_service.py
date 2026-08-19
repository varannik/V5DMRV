import time
from typing import Dict, Any, List, Tuple, Optional
from datetime import datetime
from enum import Enum
from ..core.HeuristicAnomalyDetector import HeuristicAnomalyDetector
from ..core.StatisticalAnomalyDetector import StatisticalAnomalyDetector
from ..core.context_processor import AlarmContextProcessor
from ..core.DLAnomalyDetector import DLAnomalyDetector
from ..models.schemas import (
    SensorData, DetectionResponse, HealthResponse, 
    ErrorResponse, DetectionMethod, DLDetectionResponse 
)
from ..integrations.llm import LLM
from ..utils.logging import get_logger
from ..config.settings import settings
import os
import json

logger = get_logger(__name__)

class AnomalyDetectionService:
    """Service class for managing anomaly detection operations."""
    
    def __init__(self):
        self.heuristic_detector: Optional[HeuristicAnomalyDetector] = None
        self.statistical_detector: Optional[StatisticalAnomalyDetector] = None
        self.dl_detector: Optional[DLAnomalyDetector] = None
        self._initialized = False
        
    def initialize(self) -> None:
        """Initialize all 3 anomaly detectors"""
        if self._initialized:
            return
            
        try:

            # Load the threshold values
            with open(settings.thresholds_path, "r", encoding="utf-8") as f:
                thresholds = json.load(f)

            # Check if alarm_context.json exists
            if not os.path.exists(settings.alarm_context_path):
                logger.info("alarm_context.json not found, generating from Excel...")
                AlarmContextProcessor.create_json_from_excel(
                    settings.excel_questionnaire_path,
                    output_json_path=settings.alarm_context_path
                )

            # Initialize context processor
            context_processor = AlarmContextProcessor.from_json_file(
                settings.alarm_context_path
            )

            # Initialize LLM
            llm = LLM(enabled=True)
            
            # Initialize heuristic detector
            self.heuristic_detector = HeuristicAnomalyDetector(
                thresholds=thresholds,
                context_processor=context_processor,
                llm=llm
            )

            # Initialize statistical detector
            self.statistical_detector = StatisticalAnomalyDetector(
                window_size=settings.statistical_window_size,
                min_data_points=settings.statistical_min_data_points,
                redis_host=settings.redis_host,
                redis_port=settings.redis_port,
                redis_db=settings.redis_db,
                key_prefix=settings.redis_key_prefix,
                context_processor=context_processor,
                llm=llm
            )
        

            # Initialize DL detector
            self.dl_detector = DLAnomalyDetector(
                model_path=settings.dl_model_path,
                window_size=settings.dl_window_size,
                redis_host=settings.redis_host,
                redis_port=settings.redis_port,
                redis_db=settings.redis_db,
                key_prefix=settings.redis_key_prefix
            )
                    
            self._initialized = True
            logger.info("Anomaly detection service initialized successfully")

        except Exception as e:
            self.heuristic_detector = None
            self.statistical_detector = None
            self.dl_detector = None
            self._initialized = False
            logger.error("Failed to initialize anomaly detection service", error=str(e))
            raise
    
    def detect_heuristic_anomalies(self, sensor_data: SensorData) -> DetectionResponse:
        """Run only heuristic detection."""
        if not self._initialized:
            self.initialize()
        
        start_time = time.time()

        try:
            result = self._run_heuristic_detection(sensor_data)
            return result
        except Exception as e:
            logger.error("Heuristic detection failed", error=str(e))
            return self._create_error_response(
                sensor_data.timestamp, 
                DetectionMethod.HEURISTIC, 
                (time.time() - start_time) * 1000
            )

    def _run_heuristic_detection(self, record: SensorData) -> DetectionResponse:
        """Run heuristic anomaly detection."""
        start_time = time.time()
        detector_result = self.heuristic_detector.evaluate_anomaly(record)
        processing_time = (time.time() - start_time) * 1000
        
        return DetectionResponse(
            timestamp=record.timestamp,
            method=DetectionMethod.HEURISTIC,
            results=detector_result,
            processing_time_ms=processing_time
        )

    def detect_statistical_anomalies(self, sensor_data: SensorData) -> DetectionResponse:
        """Run only statistical detection."""
        if not self._initialized:
            self.initialize()
        
        start_time = time.time()
        
        try:
            result = self._run_statistical_detection(sensor_data)
            return result
        except Exception as e:
            logger.error("Statistical detection failed", error=str(e))
            return self._create_error_response(
                sensor_data.timestamp, 
                DetectionMethod.STATISTICAL, 
                (time.time() - start_time) * 1000
            )

    def _run_statistical_detection(self, record: SensorData) -> DetectionResponse:
        """Run statistical anomaly detection."""
        start_time = time.time()
        results = self.statistical_detector.evaluate_anomaly(record)
        processing_time = (time.time() - start_time) * 1000
        
        return DetectionResponse(
            timestamp=record.timestamp,
            method=DetectionMethod.STATISTICAL,
            results=results,
            processing_time_ms=processing_time
        )
        
    
    def detect_dl_anomalies(self, sensor_data: SensorData) -> DLDetectionResponse:
        """Run only DL detection."""
        if not self._initialized:
            self.initialize()
        
        start_time = time.time()
        
        try:
            result = self._run_dl_detection(sensor_data)
            return result
        except Exception as e:
            logger.error("DL detection failed", error=str(e))
            return self._create_dl_error_response(
                sensor_data.timestamp, 
                DetectionMethod.DL, 
                (time.time() - start_time) * 1000
            )
        
    def _run_dl_detection(self, record: SensorData) -> DLDetectionResponse:
        """Run DL anomaly detection."""
        start_time = time.time()
        detector_result = self.dl_detector.evaluate_anomaly(record)
        processing_time = (time.time() - start_time) * 1000
        
        return DLDetectionResponse(
            timestamp=record.timestamp,
            method=DetectionMethod.DL,
            results=detector_result,
            processing_time_ms=processing_time
        )
        
    def _create_error_response(self, timestamp: datetime, method: DetectionMethod, processing_time: float) -> DetectionResponse:
        """Create an error response when detection fails."""
        return DetectionResponse(
            timestamp=timestamp,
            method=method,
            results={},
            processing_time_ms=processing_time
        )
    
    def _create_dl_error_response(self, timestamp: datetime, method: DetectionMethod, processing_time: float) -> DLDetectionResponse:
        """Create an error response when DL detection fails."""
        return DLDetectionResponse(
            timestamp=timestamp,
            method=method,
            results={},
            processing_time_ms=processing_time
        )
    
    def get_forecast(self, n_steps: int = 15) -> Dict:
        """
        NEW: Get multi-step forecast from DL model
        Predicts n_steps ahead and identifies upcoming anomalies
        
        Args:
            n_steps: Number of future time steps (default: 15 minutes)
        
        Returns:
            Forecast data with early warning alerts
        """
        start_time = time.time()
        
        try:
            if not self.dl_detector:
                raise RuntimeError("DL detector not initialized")
            
            forecast_result = self.dl_detector.forecast_multi_step(n_steps=n_steps)
            processing_time = (time.time() - start_time) * 1000
            
            forecast_result['processing_time_ms'] = round(processing_time, 2)
            forecast_result['timestamp'] = datetime.now().isoformat()
            
            if forecast_result.get('early_warning'):
                logger.warning(
                    "🚨 EARLY WARNING: Anomaly predicted",
                    minutes_ahead=forecast_result.get('earliest_anomaly_minutes'),
                    warnings_count=len(forecast_result.get('anomaly_warnings', []))
                )
            
            return forecast_result
            
        except Exception as e:
            logger.error("Forecast generation failed", error=str(e))
            return {
                'success': False,
                'error': str(e),
                'processing_time_ms': round((time.time() - start_time) * 1000, 2)
            }
    
    def get_system_health(self) -> Dict[str, Any]:
        """Get system health information."""
        if not self._initialized:
            return {"status": "not_initialized"}
        
        try:
            # Get Redis health
            redis_health = self.statistical_detector.get_system_health()
            
            
            # ADD DL MODEL HEALTH
            dl_health = {}
            if self.dl_detector:
                try:
                    dl_health = self.dl_detector.get_system_health()
                except Exception as e:
                    dl_health = {"error": str(e)}
            
            return {
                "status": "healthy",
                "redis_health": redis_health,
                "dl_health": dl_health,
                "detectors_initialized": True
            }
        
        except Exception as e:
            logger.error("Health check failed", error=str(e))
            return {
                "status": "unhealthy",
                "error": str(e)
            }
    

# Global service instance
anomaly_service = AnomalyDetectionService()