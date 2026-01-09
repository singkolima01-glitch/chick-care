import { useState, useEffect } from 'react';
import { Activity, Gauge, Thermometer, TrendingUp, AlertCircle, RefreshCw, Settings } from 'lucide-react';
import { useWebSocket } from '../context/WebSocketContext';
import toast from 'react-hot-toast';

interface SensorMetrics {
  name: string;
  type: string;
  status: 'online' | 'offline' | 'error';
  temperature: number;
  minTemp: number;
  maxTemp: number;
  avgTemp: number;
  pixelCount: number;
  dataPoints: number[];
  lastUpdate: Date;
  signalStrength: number;
  errorRate: number;
}

const SensorPage = () => {
  const { mlx90640Data, amg8833Data, isConnected, connect } = useWebSocket();
  const [metrics, setMetrics] = useState<{ mlx: SensorMetrics | null; amg: SensorMetrics | null }>({
    mlx: null,
    amg: null,
  });
  const [refreshInterval, setRefreshInterval] = useState(5000);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedSensor, setSelectedSensor] = useState<'mlx' | 'amg'>('mlx');
  const [chartData, setChartData] = useState<number[]>([]);

  // Update metrics whenever sensor data changes
  useEffect(() => {
    if (mlx90640Data) {
      const pixels = (mlx90640Data as any).pixels || [];
      setMetrics((prev) => ({
        ...prev,
        mlx: {
          name: 'MLX90640',
          type: 'IR Thermal Array',
          status: isConnected ? 'online' : 'error',
          temperature: mlx90640Data.averageTemp || 0,
          minTemp: mlx90640Data.minTemp || 0,
          maxTemp: mlx90640Data.maxTemp || 0,
          avgTemp: mlx90640Data.averageTemp || 0,
          pixelCount: pixels.length,
          dataPoints: pixels,
          lastUpdate: new Date(),
          signalStrength: isConnected ? 95 : 0,
          errorRate: 0,
        },
      }));

      // Update chart with latest average temp
      setChartData((prev) => [...prev.slice(-59), mlx90640Data.averageTemp || 0]);
    }

    if (amg8833Data) {
      const grid = (amg8833Data as any).grid || [];
      const flatGrid = grid.flat();
      setMetrics((prev) => ({
        ...prev,
        amg: {
          name: 'AMG8833',
          type: 'IR Thermal Sensor',
          status: isConnected ? 'online' : 'error',
          temperature: amg8833Data.averageTemp || 0,
          minTemp: amg8833Data.minTemp || 0,
          maxTemp: amg8833Data.maxTemp || 0,
          avgTemp: amg8833Data.averageTemp || 0,
          pixelCount: flatGrid.length,
          dataPoints: flatGrid,
          lastUpdate: new Date(),
          signalStrength: isConnected ? 90 : 0,
          errorRate: 0,
        },
      }));
    }
  }, [mlx90640Data, amg8833Data, isConnected]);

  // Auto-refresh functionality
  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      connect();
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, connect]);

  // Manual refresh
  const handleRefresh = () => {
    connect();
    toast.success('Refreshing sensor data...');
  };

  // Get sensor color based on status
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'online':
        return 'bg-green-500/20 text-green-400 border-green-500/30';
      case 'offline':
        return 'bg-gray-500/20 text-gray-400 border-gray-500/30';
      case 'error':
        return 'bg-red-500/20 text-red-400 border-red-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
    }
  };

  const currentMetric = selectedSensor === 'mlx' ? metrics.mlx : metrics.amg;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Sensor Functionality</h1>
          <p className="text-slate-400 mt-2">Real-time thermal sensor monitoring and analytics</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleRefresh}
            className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-lg transition-colors"
          >
            <RefreshCw size={18} />
            Refresh Now
          </button>
          <button
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors flex items-center gap-2"
          >
            <Settings size={18} />
            Settings
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <label className="text-sm text-slate-400 block mb-2">Auto-Refresh</label>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span className="text-white">{autoRefresh ? 'Enabled' : 'Disabled'}</span>
          </div>
        </div>

        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <label className="text-sm text-slate-400 block mb-2">Refresh Interval</label>
          <select
            value={refreshInterval}
            onChange={(e) => setRefreshInterval(Number(e.target.value))}
            className="w-full bg-slate-700 text-white rounded px-3 py-2"
          >
            <option value={1000}>1 second</option>
            <option value={5000}>5 seconds</option>
            <option value={10000}>10 seconds</option>
            <option value={30000}>30 seconds</option>
            <option value={60000}>1 minute</option>
          </select>
        </div>

        <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
          <label className="text-sm text-slate-400 block mb-2">Connection Status</label>
          <div className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'} animate-pulse`}></div>
            <span className={isConnected ? 'text-green-400' : 'text-red-400'}>
              {isConnected ? 'Connected' : 'Disconnected'}
            </span>
          </div>
        </div>
      </div>

      {/* Sensor Selection Tabs */}
      <div className="flex gap-2 border-b border-slate-700">
        <button
          onClick={() => setSelectedSensor('mlx')}
          className={`px-4 py-3 font-medium transition-colors ${
            selectedSensor === 'mlx'
              ? 'text-primary border-b-2 border-primary'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            <Thermometer size={18} />
            MLX90640
          </div>
        </button>
        <button
          onClick={() => setSelectedSensor('amg')}
          className={`px-4 py-3 font-medium transition-colors ${
            selectedSensor === 'amg'
              ? 'text-primary border-b-2 border-primary'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            <Gauge size={18} />
            AMG8833
          </div>
        </button>
      </div>

      {/* Main Sensor Card */}
      {currentMetric && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Metrics */}
          <div className="lg:col-span-2 space-y-6">
            {/* Status Card */}
            <div className={`rounded-lg p-6 border ${getStatusColor(currentMetric.status)}`}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-xl font-bold">{currentMetric.name}</h3>
                  <p className="text-sm opacity-80 mt-1">{currentMetric.type}</p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold">{currentMetric.temperature.toFixed(1)}°C</div>
                  <p className="text-xs opacity-75 mt-1">
                    Last update: {currentMetric.lastUpdate.toLocaleTimeString()}
                  </p>
                </div>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
                <p className="text-xs text-slate-400 mb-2">Minimum</p>
                <p className="text-2xl font-bold text-cyan-400">{currentMetric.minTemp.toFixed(1)}°C</p>
              </div>
              <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
                <p className="text-xs text-slate-400 mb-2">Average</p>
                <p className="text-2xl font-bold text-yellow-400">{currentMetric.avgTemp.toFixed(1)}°C</p>
              </div>
              <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
                <p className="text-xs text-slate-400 mb-2">Maximum</p>
                <p className="text-2xl font-bold text-red-400">{currentMetric.maxTemp.toFixed(1)}°C</p>
              </div>
              <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
                <p className="text-xs text-slate-400 mb-2">Pixels</p>
                <p className="text-2xl font-bold text-blue-400">{currentMetric.pixelCount}</p>
              </div>
            </div>

            {/* Temperature Trend Chart */}
            <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
              <h4 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <TrendingUp size={20} />
                Temperature Trend
              </h4>
              <div className="h-48 flex items-end justify-between gap-1 bg-slate-900/50 rounded p-4">
                {chartData.length > 0 ? (
                  chartData.map((temp, idx) => {
                    const minChart = Math.min(...chartData);
                    const maxChart = Math.max(...chartData);
                    const range = maxChart - minChart || 1;
                    const height = ((temp - minChart) / range) * 100;
                    const hue = ((temp - minChart) / range) * 240; // Blue to Red

                    return (
                      <div
                        key={idx}
                        className="flex-1 rounded-t bg-gradient-to-t"
                        style={{
                          height: `${Math.max(height, 5)}%`,
                          backgroundColor: `hsl(${240 - hue}, 100%, 50%)`,
                          opacity: 0.8,
                        }}
                        title={`${temp.toFixed(1)}°C`}
                      />
                    );
                  })
                ) : (
                  <div className="w-full text-center text-slate-400">No data available</div>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Last 60 readings • Range: {Math.min(...chartData).toFixed(1)}°C - {Math.max(...chartData).toFixed(1)}°C
              </p>
            </div>
          </div>

          {/* Right: Sensor Details */}
          <div className="space-y-4">
            {/* Signal Strength */}
            <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
              <p className="text-sm text-slate-400 mb-3 flex items-center gap-2">
                <Activity size={16} />
                Signal Strength
              </p>
              <div className="space-y-2">
                <div className="w-full bg-slate-700 rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-green-400 to-emerald-500 h-2 rounded-full transition-all"
                    style={{ width: `${currentMetric.signalStrength}%` }}
                  />
                </div>
                <p className="text-2xl font-bold text-green-400">{currentMetric.signalStrength}%</p>
              </div>
            </div>

            {/* Error Rate */}
            <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
              <p className="text-sm text-slate-400 mb-3 flex items-center gap-2">
                <AlertCircle size={16} />
                Error Rate
              </p>
              <div className="space-y-2">
                <div className="w-full bg-slate-700 rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-red-500 to-red-400 h-2 rounded-full transition-all"
                    style={{ width: `${currentMetric.errorRate}%` }}
                  />
                </div>
                <p className="text-2xl font-bold text-emerald-400">{currentMetric.errorRate}%</p>
              </div>
            </div>

            {/* Sensor Info */}
            <div className="bg-slate-800 rounded-lg p-4 border border-slate-700 space-y-3">
              <div>
                <p className="text-xs text-slate-400">Sensor Type</p>
                <p className="text-sm font-medium text-white">{currentMetric.type}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Resolution</p>
                <p className="text-sm font-medium text-white">
                  {currentMetric.name === 'MLX90640' ? '32×24 pixels' : '8×8 pixels'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Status</p>
                <span
                  className={`inline-block px-2 py-1 rounded text-xs font-medium capitalize ${getStatusColor(
                    currentMetric.status
                  )}`}
                >
                  {currentMetric.status}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* No Data Message */}
      {!currentMetric && (
        <div className="bg-slate-800 rounded-lg p-12 border border-slate-700 text-center">
          <AlertCircle size={48} className="mx-auto mb-4 text-slate-400" />
          <h3 className="text-xl font-semibold text-white mb-2">No Sensor Data</h3>
          <p className="text-slate-400 mb-4">
            {isConnected
              ? 'Waiting for sensor data...'
              : 'Connection lost. Please reconnect to view sensor data.'}
          </p>
          <button
            onClick={handleRefresh}
            className="px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-lg transition-colors"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Sensor Specifications */}
      <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
        <h3 className="text-lg font-semibold text-white mb-4">Sensor Specifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="font-medium text-cyan-400 mb-3">MLX90640</h4>
            <ul className="space-y-2 text-sm text-slate-300">
              <li>• Resolution: 32×24 pixels (768 total)</li>
              <li>• I2C Address: 0x33</li>
              <li>• Field of View: 55°</li>
              <li>• Operating Range: -50°C to +150°C</li>
              <li>• Refresh Rate: 8 Hz</li>
            </ul>
          </div>
          <div>
            <h4 className="font-medium text-purple-400 mb-3">AMG8833</h4>
            <ul className="space-y-2 text-sm text-slate-300">
              <li>• Resolution: 8×8 pixels (64 total)</li>
              <li>• I2C Address: 0x68 / 0x69</li>
              <li>• Field of View: 60°</li>
              <li>• Operating Range: -20°C to +80°C</li>
              <li>• Refresh Rate: 10 Hz</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SensorPage;
