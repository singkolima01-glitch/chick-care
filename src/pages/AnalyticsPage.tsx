import { useEffect, useState, useCallback } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { ChartOptions } from "chart.js";
import { Thermometer, RefreshCw } from "lucide-react";
import { useWebSocket } from "../context/WebSocketContext";

import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
} from "firebase/firestore";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

const firebaseConfig = {
  apiKey: "AIzaSyDbsQr9Zc0d8pQ4UZq8pvPNYwRy1kCus4I",
  authDomain: "chick-care.firebaseapp.com",
  projectId: "chick-care",
  storageBucket: "chick-care.firebasestorage.app",
  messagingSenderId: "263448907312",
  appId: "1:263448907312:web:bbc4d15d1b6d230769e7f5",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

type SensorReading = {
  temperature: number;
  humidity: number;
  timestamp: Date;
};

interface TemperatureDataPoint {
  timestamp: Date;
  bodyTemp: number;
  envTemp: number;
}

// Create mock historical data for chick body temperature
const generateHistoricalData = (): TemperatureDataPoint[] => {
  const data: TemperatureDataPoint[] = [];
  const now = new Date();

  for (let i = 24; i >= 0; i--) {
    const timestamp = new Date(now.getTime() - i * 3600000); // hourly data
    const bodyTemp = 36 + Math.random() * 5;
    const envTemp = 28 + Math.random() * 7;

    data.push({
      timestamp,
      bodyTemp,
      envTemp,
    });
  }

  return data;
};

const AnalyticsPage = () => {
  const { mlx90640Data, environmentTemp } = useWebSocket();
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [historicalData, setHistoricalData] = useState<TemperatureDataPoint[]>([]);

  const fetchReadings = useCallback(async () => {
    try {
      setIsRefreshing(true);
      const q = query(
        collection(db, "sensor_readings"),
        orderBy("timestamp", "desc"),
        limit(30) // last 30 readings
      );
      const querySnapshot = await getDocs(q);

      const data: SensorReading[] = [];
      querySnapshot.forEach((doc) => {
        const docData = doc.data();
        data.push({
          temperature: docData.temperature,
          humidity: docData.humidity,
          timestamp: docData.timestamp?.toDate
            ? docData.timestamp.toDate()
            : new Date(docData.timestamp), // fallback
        });
      });

      // Reverse to get oldest first (for chart)
      setReadings(data.reverse());
      setLastFetched(new Date());
    } catch (error) {
      console.error("Error fetching sensor readings:", error);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // Realtime listener: update when new readings are added to Firestore
  useEffect(() => {
    const q = query(
      collection(db, "sensor_readings"),
      orderBy("timestamp", "desc"),
      limit(30)
    );

    // Subscribe to realtime updates
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: SensorReading[] = [];
        snapshot.forEach((doc) => {
          const docData = doc.data();
          data.push({
            temperature: docData.temperature,
            humidity: docData.humidity,
            timestamp: docData.timestamp?.toDate
              ? docData.timestamp.toDate()
              : new Date(docData.timestamp),
          });
        });

        setReadings(data.reverse());
        setLastFetched(new Date());
      },
      (err) => {
        console.error("Realtime listener error:", err);
      }
    );

    // initial manual fetch fallback (in case listener misses something)
    fetchReadings();

    return () => unsubscribe();
  }, [fetchReadings]);

  // Initialize historical data for chick body temperature
  useEffect(() => {
    setHistoricalData(generateHistoricalData());
  }, []);

  // Add current data point when MLX90640 data updates
  useEffect(() => {
    if (mlx90640Data?.sensorType === 'MLX90640') {
      const newDataPoint: TemperatureDataPoint = {
        timestamp: new Date(),
        bodyTemp: mlx90640Data.averageTemp,
        envTemp: environmentTemp,
      };

      setHistoricalData((prev) => [...prev.slice(1), newDataPoint]);
    }
  }, [mlx90640Data, environmentTemp]);

  // Show latest reading for StatCard summary
  const latest = readings[readings.length - 1] || {
    temperature: 0,
    humidity: 0,
  };

  // Prepare chart data for temperature
  const temperatureChartData = {
    labels: readings.map((r) =>
      r.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    ),
    datasets: [
      {
        label: "Temperature (°C)",
        data: readings.map((r) => r.temperature),
        borderColor: "#FF6384",
        backgroundColor: "rgba(255, 99, 132, 0.2)",
        tension: 0.4,
      },
    ],
  };

  // Prepare chart data for humidity
  const humidityChartData = {
    labels: readings.map((r) =>
      r.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    ),
    datasets: [
      {
        label: "Humidity (%)",
        data: readings.map((r) => r.humidity),
        borderColor: "#36A2EB",
        backgroundColor: "rgba(54, 162, 235, 0.2)",
        tension: 0.4,
      },
    ],
  };

  const temperatureChartOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: "index" as const,
      intersect: false,
    },
    scales: {
      y: {
        type: "linear" as const,
        display: true,
        position: "left" as const,
        title: {
          display: true,
          text: "Temperature (°C)",
        },
      },
      x: {
        ticks: {
          maxRotation: 45,
          minRotation: 45,
        },
      },
    },
    plugins: {
      legend: {
        position: "top" as const,
        labels: {
          color: "white",
        },
      },
      tooltip: {
        enabled: true,
        mode: "nearest" as const,
        callbacks: {
          label: function (context) {
            return `${context.dataset.label}: ${context.parsed.y.toFixed(1)}`;
          },
        },
      },
    },
  };

  const humidityChartOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: "index" as const,
      intersect: false,
    },
    scales: {
      y: {
        type: "linear" as const,
        display: true,
        position: "left" as const,
        title: {
          display: true,
          text: "Humidity (%)",
        },
      },
      x: {
        ticks: {
          maxRotation: 45,
          minRotation: 45,
        },
      },
    },
    plugins: {
      legend: {
        position: "top" as const,
        labels: {
          color: "white",
        },
      },
      tooltip: {
        enabled: true,
        mode: "nearest" as const,
        callbacks: {
          label: function (context) {
            return `${context.dataset.label}: ${context.parsed.y.toFixed(1)}`;
          },
        },
      },
    },
  };

  // Prepare chart data for chick body temperature
  const chickBodyTempChartData = {
    labels: historicalData.map((d) => {
      return d.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }),
    datasets: [
      {
        label: 'Body Temp',
        data: historicalData.map((d) => d.bodyTemp),
        borderColor: '#3B82F6',
        backgroundColor: 'rgba(59, 130, 246, 0.5)',
        tension: 0.4,
        pointRadius: 3,
      },
    ],
  };

  const chickBodyTempChartOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      y: {
        beginAtZero: false,
        min: 25,
        max: 45,
        grid: {
          color: 'rgba(255, 255, 255, 0.1)',
        },
        ticks: {
          color: 'rgba(255, 255, 255, 0.7)',
        },
      },
      x: {
        grid: {
          color: 'rgba(255, 255, 255, 0.1)',
        },
        ticks: {
          color: 'rgba(255, 255, 255, 0.7)',
        },
      },
    },
    plugins: {
      legend: {
        position: 'bottom' as const,
        labels: {
          color: 'rgba(255, 255, 255, 0.7)',
        },
      },
      tooltip: {
        backgroundColor: 'rgba(30, 41, 59, 0.8)',
        titleColor: 'rgba(255, 255, 255, 0.9)',
        bodyColor: 'rgba(255, 255, 255, 0.7)',
        borderColor: 'rgba(59, 130, 246, 0.5)',
        borderWidth: 1,
      },
    },
  };

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-700 rounded-lg p-6 border border-slate-600">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">
              Analytics Dashboard
            </h1>
            <p className="text-slate-300 mt-2">
              Real-time sensor data and insights
            </p>
            {lastFetched && (
              <p className="text-sm text-slate-400 mt-3">
                Last updated: {lastFetched.toLocaleTimeString()}
                <span className="text-xs text-slate-500 ml-2">
                  ({Math.round((Date.now() - lastFetched.getTime()) / 1000)}s
                  ago)
                </span>
              </p>
            )}
          </div>
          <button
            onClick={() => fetchReadings()}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 text-white rounded-lg transition-colors font-medium"
          >
            <RefreshCw
              size={18}
              className={isRefreshing ? "animate-spin" : ""}
            />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* Summary Stats Card */}
      <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex items-center gap-4">
            <div className="bg-blue-500/20 rounded-lg p-4">
              <Thermometer size={28} className="text-blue-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Current Temperature</p>
              <p className="text-3xl font-bold text-white">
                {latest.temperature.toFixed(1)}°C
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="bg-cyan-500/20 rounded-lg p-4">
              <Thermometer size={28} className="text-cyan-400" />
            </div>
            <div>
              <p className="text-slate-400 text-sm">Current Humidity</p>
              <p className="text-3xl font-bold text-white">
                {latest.humidity.toFixed(1)}%
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Chick Body Temperature - Full Width Extended */}
      <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
        <div className="mb-6">
          <h2 className="text-2xl font-bold text-white">
            Chick Body Temperature
          </h2>
          <p className="text-slate-400 text-sm mt-1">24-hour monitoring data - Real-time chick health tracking</p>
        </div>
        <div style={{ height: "500px" }}>
          <Line data={chickBodyTempChartData} options={chickBodyTempChartOptions} />
        </div>
      </div>

      {/* Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Temperature Chart */}
        <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-white">
              Environmental Temperature Analytics
            </h2>
            <p className="text-slate-400 text-sm mt-1">Last 30 readings</p>
          </div>
          <div style={{ height: "300px" }}>
            <Line data={temperatureChartData} options={temperatureChartOptions} />
          </div>
        </div>

        {/* Humidity Chart */}
        <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-white">
              Humidity Analytics
            </h2>
            <p className="text-slate-400 text-sm mt-1">Last 30 readings</p>
          </div>
          <div style={{ height: "300px" }}>
            <Line data={humidityChartData} options={humidityChartOptions} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalyticsPage;
