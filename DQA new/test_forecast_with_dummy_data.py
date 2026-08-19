#!/usr/bin/env python3
"""
Test script to populate Redis buffer with realistic dummy data
that contains patterns and upcoming anomalies for testing the forecast feature.
"""

import redis
import json
import numpy as np
from datetime import datetime, timedelta
import time
import os

# Configuration - Try to get from environment first
REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))
REDIS_DB = int(os.getenv("REDIS_DB", "0"))
REDIS_PREFIX = "anomaly_detection"

# Sensor features (must match the trained model)
SENSORS = [
    "CO2_FLOW_RATE",
    "CO2_INLET_TEMPERATURE", 
    "HASA-4_TUBING_PRESSURE",
    "LIQUID_TRACER_FLOW_RATE"
]

# Base values and patterns
SENSOR_CONFIG = {
    "CO2_FLOW_RATE": {
        "base": 90.0,
        "normal_range": (80, 110),
        "anomaly_threshold": 130,
        "noise_level": 2.0,
        "trend": 0.1  # Slowly increasing trend
    },
    "CO2_INLET_TEMPERATURE": {
        "base": 35.0,
        "normal_range": (30, 40),
        "anomaly_threshold": 45,
        "noise_level": 1.0,
        "trend": 0.05
    },
    "HASA-4_TUBING_PRESSURE": {
        "base": 1000.0,
        "normal_range": (950, 1050),
        "anomaly_threshold": 1100,
        "noise_level": 5.0,
        "trend": 0.2
    },
    "LIQUID_TRACER_FLOW_RATE": {
        "base": 50.0,
        "normal_range": (40, 60),
        "anomaly_threshold": 70,
        "noise_level": 1.5,
        "trend": 0.08
    }
}

def generate_realistic_data_with_upcoming_anomaly(num_points=60):
    """
    Generate realistic sensor data with:
    - Normal patterns for first 45 points
    - Gradual increase leading to anomaly in last 15 points
    """
    data_points = []
    
    for i in range(num_points):
        point = {}
        
        for sensor in SENSORS:
            config = SENSOR_CONFIG[sensor]
            base = config["base"]
            noise = config["noise_level"]
            trend = config["trend"]
            
            # Add sinusoidal pattern (simulating daily cycles)
            cycle = np.sin(i * 2 * np.pi / 20) * (noise * 2)
            
            # Add random noise
            random_noise = np.random.normal(0, noise)
            
            # Add gradual trend
            trend_component = trend * i
            
            # Add anomaly pattern in last 15 points
            if i >= 45:
                # Exponentially increasing anomaly
                anomaly_factor = ((i - 45) / 15) ** 2  # Quadratic increase
                anomaly_component = anomaly_factor * (config["anomaly_threshold"] - base) * 0.7
            else:
                anomaly_component = 0
            
            # Calculate final value
            value = base + cycle + random_noise + trend_component + anomaly_component
            
            # Ensure value is positive
            value = max(value, 0.1)
            
            point[sensor] = float(value)
        
        data_points.append(point)
    
    return data_points

def generate_sudden_spike_data(num_points=60):
    """
    Generate data with sudden spike that the forecast should catch
    """
    data_points = []
    
    for i in range(num_points):
        point = {}
        
        for sensor in SENSORS:
            config = SENSOR_CONFIG[sensor]
            base = config["base"]
            noise = config["noise_level"]
            
            # Normal pattern
            cycle = np.sin(i * 2 * np.pi / 20) * (noise * 2)
            random_noise = np.random.normal(0, noise)
            value = base + cycle + random_noise
            
            # Add subtle pre-spike pattern (small increase before spike)
            if i >= 50:
                pre_spike_factor = (i - 50) / 10
                value += pre_spike_factor * noise * 3
            
            point[sensor] = float(max(value, 0.1))
        
        data_points.append(point)
    
    return data_points

def generate_declining_pattern_data(num_points=60):
    """
    Generate data with declining pattern (pressure drop scenario)
    """
    data_points = []
    
    for i in range(num_points):
        point = {}
        
        for sensor in SENSORS:
            config = SENSOR_CONFIG[sensor]
            base = config["base"]
            noise = config["noise_level"]
            
            # Add noise
            random_noise = np.random.normal(0, noise)
            
            # Add declining trend in last 20 points
            if i >= 40:
                decline_factor = (i - 40) / 20
                decline = -decline_factor * base * 0.15  # 15% decline
            else:
                decline = 0
            
            value = base + random_noise + decline
            point[sensor] = float(max(value, 0.1))
        
        data_points.append(point)
    
    return data_points

def populate_redis_buffer(data_points, buffer_key="dl_buffer"):
    """
    Populate Redis buffer with the generated data points
    """
    r = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, db=REDIS_DB)
    
    # Clear existing buffer
    full_key = f"{REDIS_PREFIX}:{buffer_key}"
    r.delete(full_key)
    
    print(f"📝 Populating Redis buffer: {full_key}")
    print(f"   Sensors: {SENSORS}")
    print(f"   Data points: {len(data_points)}")
    
    # Add each data point to the buffer
    for idx, point in enumerate(data_points):
        # Create ordered list of values matching sensor order
        values = [point[sensor] for sensor in SENSORS]
        r.rpush(full_key, json.dumps(values))
    
    # Verify
    buffer_length = r.llen(full_key)
    print(f"✅ Buffer populated with {buffer_length} points")
    
    # Show first and last points
    first_point = json.loads(r.lindex(full_key, 0))
    last_point = json.loads(r.lindex(full_key, -1))
    
    print(f"\n📊 First point:")
    for i, sensor in enumerate(SENSORS):
        print(f"   {sensor}: {first_point[i]:.2f}")
    
    print(f"\n📊 Last point (current):")
    for i, sensor in enumerate(SENSORS):
        print(f"   {sensor}: {last_point[i]:.2f}")
    
    return buffer_length

def main():
    print("="*70)
    print("🔮 FORECAST TESTING - DUMMY DATA GENERATOR")
    print("="*70)
    print()
    
    print("Select a test scenario:")
    print("1. Gradual Anomaly Build-up (recommended for first test)")
    print("2. Sudden Spike Pattern")
    print("3. Declining Pressure Pattern")
    print("4. Random walk (no clear pattern)")
    print()
    
    choice = input("Enter choice (1-4) [default: 1]: ").strip() or "1"
    
    print()
    print("Generating test data...")
    
    if choice == "1":
        print("📈 Scenario: Gradual anomaly build-up over last 15 minutes")
        data_points = generate_realistic_data_with_upcoming_anomaly(60)
    elif choice == "2":
        print("📈 Scenario: Sudden spike with pre-spike pattern")
        data_points = generate_sudden_spike_data(60)
    elif choice == "3":
        print("📉 Scenario: Declining pressure pattern")
        data_points = generate_declining_pattern_data(60)
    else:
        print("📈 Scenario: Random walk")
        # Generate simple random walk
        data_points = []
        for i in range(60):
            point = {sensor: max(SENSOR_CONFIG[sensor]["base"] + 
                    np.random.normal(0, SENSOR_CONFIG[sensor]["noise_level"]), 0.1)
                    for sensor in SENSORS}
            data_points.append(point)
    
    print()
    
    try:
        buffer_length = populate_redis_buffer(data_points)
        
        print()
        print("="*70)
        print("✅ SUCCESS! Redis buffer populated with test data")
        print("="*70)
        print()
        print("📋 Next steps:")
        print("   1. Open your browser to: http://localhost:8080/dashboard/predictive-forecast")
        print("   2. Click 'Generate Forecast'")
        print("   3. Observe the predicted patterns and anomaly warnings")
        print()
        print("🔄 To test again with different data, run this script again")
        print()
        
    except Exception as e:
        print(f"❌ Error: {e}")
        print()
        print("Make sure Redis is running and accessible at localhost:6379")
        return 1
    
    return 0

if __name__ == "__main__":
    exit(main())

