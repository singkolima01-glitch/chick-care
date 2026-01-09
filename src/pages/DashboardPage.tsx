import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import ThermalVisualization from "../components/thermal/ThermalVisualization";
import { useWebSocket, MLX90640Data } from "../context/WebSocketContext";
import { useAlertStore } from "../stores/alertStore";
import { formatAlertTime } from "../stores/alertStore";
import toast from "react-hot-toast";
import { useMLX90640Frame } from "../hooks/useMLX90640Frame";

const DashboardPage = () => {
  const navigate = useNavigate();
  const {
    mlx90640Data,
    isConnected,
    connect,
    hasRealData,
  } = useWebSocket();
  const { alerts, addAlert } = useAlertStore();
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const mlxData = useMLX90640Frame();

  // Debug logging
  useEffect(() => {
    console.log('[Dashboard] Data status:', {
      isConnected,
      hasRealData,
      mlx90640Data: mlx90640Data ? {
        sensorType: mlx90640Data.sensorType,
        pixels: mlx90640Data.pixels?.length,
        minTemp: mlx90640Data.minTemp,
        maxTemp: mlx90640Data.maxTemp,
        averageTemp: mlx90640Data.averageTemp
      } : null,
      mlxData: mlxData ? {
        sensorType: mlxData.sensorType,
        dataType: 'pixels' in mlxData ? 'pixels' : 'grid'
      } : null
    });
  }, [isConnected, hasRealData, mlx90640Data, mlxData]);

  // No mock UI fallbacks: only show real sensor data when present.

  useEffect(() => {
    if (mlx90640Data) {
      setLastUpdated(new Date());
    }
  }, [mlx90640Data]);

  // Check for high temperature and create alert
  useEffect(() => {
    if (mlxData && mlxData.maxTemp >= 40) {
      const message = `Temperature anomaly detected: ${mlxData.maxTemp.toFixed(1)}°C`;
      const existingAlert = alerts.find(a => a.message === message);
      if (!existingAlert) {
        addAlert({
          type: 'warning',
          message,
        });
        toast.error(message);
      }
    }
  }, [mlxData, alerts, addAlert]);

  // Consider sensor "online" only if we have a recent frame (to avoid showing stale/mock data)
  const now = Date.now();
  const mlxTimestamp =
    mlx90640Data && (mlx90640Data as any).timestamp
      ? (mlx90640Data as any).timestamp
      : 0;
  const timeDiff = now - mlxTimestamp;
  const SENSOR_ONLINE_MS = 20 * 1000; // 20 seconds freshness window
  const mlxOnline = !!mlx90640Data && timeDiff < SENSOR_ONLINE_MS;

  // Add handler for Refresh Data button
  const handleRefreshData = () => {
    connect();
    toast.success("Refreshing data...");
  };

  // Add handler for alert click
  const handleAlertClick = () => {
    navigate('/alerts');
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Dashboard</h1>
          <p className="text-slate-400 mt-1">
            Monitoring system status and key metrics
          </p>
        </div>
        <div className="flex items-center mt-4 md:mt-0 space-x-2">
          <div className="text-sm text-slate-400">
            Last updated: {lastUpdated.toLocaleTimeString()}
          </div>
          <div>
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                hasRealData
                  ? "bg-emerald-600 text-white"
                  : "bg-orange-600 text-white"
              }`}
            >
              {hasRealData ? "Real Data" : "Data Unavailable"}
            </span>
          </div>
          <div className="text-xs text-slate-400">
            WS: {isConnected ? "Connected" : "Disconnected"} | 
            MLX: {mlx90640Data ? `${mlx90640Data.pixels?.length || 0}px` : "No data"} | 
            Effective: {mlxData ? mlxData.sensorType : "None"}
          </div>
          <button
            className="px-3 py-1 bg-primary text-white text-sm rounded hover:bg-primary-dark transition-colors"
            onClick={handleRefreshData}
          >
            Refresh Data
          </button>
        </div>
      </div>

      {/* Main Content - Thermal Cameras Section */}
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-white">🐔 Chick Health Monitoring</h2>
        <div className="grid grid-cols-1 gap-6">
          {/* MLX90640 Thermal Camera Card - Modern Design */}
          <div className="group relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 border border-slate-700/60 shadow-2xl hover:shadow-3xl hover:border-slate-600/80 transition-all duration-500">
            {/* Animated background gradients */}
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 via-purple-500/5 to-pink-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700 animate-pulse"></div>

            <div className="relative p-6 space-y-6">
              {/* Modern Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <div className="relative">
                    <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-yellow-600 rounded-xl flex items-center justify-center shadow-lg">
                      <div className="text-2xl">🐔</div>
                    </div>
                    <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-400 rounded-full border-2 border-slate-900 animate-pulse"></div>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-white flex items-center gap-3">
                      {mlxData?.sensorType || "Thermal"} Chick Health Monitor
                      <span className="px-2 py-1 bg-emerald-500/20 text-emerald-400 text-xs font-semibold rounded-full border border-emerald-500/30">
                        ACTIVE
                      </span>
                    </h3>
                    <p className="text-sm text-slate-400 mt-1">
                      Chick Detection • {mlxData?.sensorType === "MLX90640" ? "32×24" : mlxData?.sensorType === "AMG8833" ? "8×8" : "Unknown"} Resolution • Health Monitoring Enabled
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-3">
                  <div className="text-right">
                    <div className="text-xs text-slate-500 uppercase tracking-wide">Status</div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`w-2 h-2 rounded-full ${mlxOnline ? 'bg-emerald-400 shadow-lg shadow-emerald-400/50' : 'bg-red-400'}`}></span>
                      <span className={`text-sm font-semibold ${mlxOnline ? 'text-emerald-400' : 'text-red-400'}`}>
                        {mlxOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Enhanced Thermal Visualization Container */}
              <div className="bg-slate-900/60 rounded-2xl p-6 backdrop-blur-sm border border-slate-700/40 shadow-inner">
                <ThermalVisualization data={mlxData} sensorType={mlxData?.sensorType || "MLX90640"} />
              </div>

              {/* Modern Stats Grid with Real Sensor Data */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-gradient-to-br from-slate-800/80 to-slate-900/80 rounded-xl p-4 border border-slate-700/50 hover:border-cyan-500/30 transition-all duration-300 group/stat">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Current Range</p>
                      <p className="text-lg font-bold text-cyan-400 group-hover/stat:text-cyan-300 transition-colors">
                        {mlxData ? `${mlxData.minTemp?.toFixed(1)}-${mlxData.maxTemp?.toFixed(1)}°C` : '--°C'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">Live temperature range</p>
                    </div>
                    <div className="w-8 h-8 bg-cyan-500/20 rounded-lg flex items-center justify-center">
                      <div className="text-sm">🌡️</div>
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-slate-800/80 to-slate-900/80 rounded-xl p-4 border border-slate-700/50 hover:border-emerald-500/30 transition-all duration-300 group/stat">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Average Temp</p>
                      <p className="text-lg font-bold text-emerald-400 group-hover/stat:text-emerald-300 transition-colors">
                        {mlxData?.averageTemp ? `${mlxData.averageTemp.toFixed(1)}°C` : '--°C'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">Sensor average</p>
                    </div>
                    <div className="w-8 h-8 bg-emerald-500/20 rounded-lg flex items-center justify-center">
                      <div className="text-sm">📈</div>
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-slate-800/80 to-slate-900/80 rounded-xl p-4 border border-slate-700/50 hover:border-orange-500/30 transition-all duration-300 group/stat">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Sensor Status</p>
                      <p className="text-lg font-bold text-orange-400 group-hover/stat:text-orange-300 transition-colors">
                        {mlxOnline ? 'Online' : 'Offline'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {mlxData?.sensorType || 'No data'} • {mlxOnline ? 'Live' : 'Stale'}
                      </p>
                    </div>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${mlxOnline ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                      <div className="text-sm">{mlxOnline ? '🟢' : '🔴'}</div>
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-slate-800/80 to-slate-900/80 rounded-xl p-4 border border-slate-700/50 hover:border-purple-500/30 transition-all duration-300 group/stat">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Chick Detection</p>
                      <p className="text-lg font-bold text-purple-400 group-hover/stat:text-purple-300 transition-colors">
                        {(mlx90640Data as any)?.detection?.chickCount !== undefined
                          ? `${(mlx90640Data as any).detection.chickCount} detected`
                          : 'Monitoring'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {(mlx90640Data as any)?.detection?.healthStatus || 'Active scan'}
                      </p>
                    </div>
                    <div className="w-8 h-8 bg-purple-500/20 rounded-lg flex items-center justify-center">
                      <div className="text-sm">🐔</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Active Alerts */}
        <div className="group relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-slate-700/50 shadow-xl">
          <div className="absolute inset-0 bg-gradient-to-br from-red-500/5 via-transparent to-orange-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>

          <div className="relative p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h2 
                onClick={handleAlertClick}
                className="text-lg font-semibold text-white flex items-center gap-2 cursor-pointer hover:text-blue-400 transition-colors"
              >
                <AlertTriangle size={20} className="text-orange-400" />
                Active Alerts
              </h2>
              <span className="bg-slate-700/50 text-slate-300 text-xs font-semibold px-3 py-1 rounded-full">
                {alerts.filter((a) => !a.isRead).length} unread
              </span>
            </div>

            <div className="space-y-2">
              {alerts.length > 0 ? (
                alerts.slice(0, 4).map((alert) => (
                  <div
                    key={alert.id}
                    onClick={handleAlertClick}
                    className={`group/alert p-3 rounded-lg backdrop-blur-sm border-l-4 transition-all duration-200 hover:shadow-lg cursor-pointer ${
                      alert.type === "critical"
                        ? "bg-red-500/10 border-l-red-500 hover:bg-red-500/15"
                        : alert.type === "warning"
                        ? "bg-orange-500/10 border-l-orange-500 hover:bg-orange-500/15"
                        : "bg-blue-500/10 border-l-blue-500 hover:bg-blue-500/15"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex items-start gap-3 flex-1">
                        <div
                          className={`mt-0.5 p-1 rounded ${
                            alert.type === "critical"
                              ? "bg-red-500/20"
                              : alert.type === "warning"
                              ? "bg-orange-500/20"
                              : "bg-blue-500/20"
                          }`}
                        >
                          <AlertTriangle
                            size={14}
                            className={
                              alert.type === "critical"
                                ? "text-red-400"
                                : alert.type === "warning"
                                ? "text-orange-400"
                                : "text-blue-400"
                            }
                          />
                        </div>
                        <div className="flex-1">
                          <p
                            className={`text-sm font-medium ${
                              alert.type === "critical"
                                ? "text-red-300"
                                : alert.type === "warning"
                                ? "text-orange-300"
                                : "text-blue-300"
                            }`}
                          >
                            {alert.message}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {formatAlertTime(alert.timestamp)}
                          </p>
                        </div>
                      </div>
                      <button className="opacity-0 group-hover/alert:opacity-100 transition-opacity text-slate-400 hover:text-white hover:bg-slate-700/50 p-1 rounded">
                        <span className="sr-only">Dismiss</span>✕
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8">
                  <div className="inline-block p-3 bg-emerald-500/10 rounded-full mb-2">
                    <AlertTriangle size={24} className="text-emerald-400" />
                  </div>
                  <p className="text-slate-400">No active alerts</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Your system is operating normally
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};

export default DashboardPage;
