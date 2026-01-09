import { useState, useEffect, useRef } from "react";
import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import {
  useAlertStore,
  formatAlertTime,
  AlertType,
} from "../stores/alertStore";
import { Unsubscribe } from "firebase/firestore";

import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
} from "firebase/firestore";

// Firebase config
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

// Style map
const alertTypeStyles = {
  critical: {
    icon: <AlertCircle size={20} />,
    bg: "bg-danger/20",
    border: "border-danger",
    text: "text-danger",
  },
  warning: {
    icon: <AlertTriangle size={20} />,
    bg: "bg-warning/20",
    border: "border-warning",
    text: "text-warning",
  },
  notification: {
    icon: <Info size={20} />,
    bg: "bg-info/20",
    border: "border-info",
    text: "text-info",
  },
};

const AlertsPage = () => {
  const { alerts } = useAlertStore();

  const [filter, setFilter] = useState<AlertType | "all">("all");

  const [sensorReadings, setSensorReadings] = useState<
    Array<{
      id: string;
      temperature: number;
      humidity: number;
      timestamp: Date;
    }>
  >([]);

  const listenerRef = useRef<Unsubscribe | null>(null);

  const TOO_LOW_THRESHOLD = 18;
  const TOO_HIGH_THRESHOLD = 30;

  // 🔥 Firestore Listener
  const startListener = () => {
    const q = query(
      collection(db, "sensor_readings"),
      orderBy("timestamp", "desc"),
      limit(50)
    );

    listenerRef.current = onSnapshot(q, (snapshot) => {
      const readings: Array<{
        id: string;
        temperature: number;
        humidity: number;
        timestamp: Date;
      }> = [];

      snapshot.forEach((doc) => {
        const data = doc.data();

        let temp = 0;
        if (typeof data.temperature === "number") temp = data.temperature;
        else if (typeof data.temperature === "string")
          temp = Number(data.temperature);
        else if (data.temperature?.toNumber) temp = data.temperature.toNumber();

        readings.push({
          id: doc.id,
          temperature: temp,
          humidity: data.humidity ?? 0,
          timestamp: data.timestamp?.toDate?.() || new Date(),
        });
      });

      setSensorReadings(readings);
    });
  };

  // Run listener
  useEffect(() => {
    startListener();
    return () => {
      if (listenerRef.current) listenerRef.current();
    };
  }, []);

  // Convert readings → alerts
  const sensorAlerts = sensorReadings.map((reading) => {
    let alertType: AlertType =
      reading.temperature < TOO_LOW_THRESHOLD
        ? "critical"
        : reading.temperature > TOO_HIGH_THRESHOLD
        ? "warning"
        : "notification";

    return {
      id: `sensor-${reading.id}`,
      type: alertType,
      message: `Temperature: ${reading.temperature}°C, Humidity: ${reading.humidity}%`,
      timestamp: reading.timestamp,
      isRead: false,
      value: reading.temperature,
    };
  });

  const allAlerts = [...alerts, ...sensorAlerts];

  const filteredAlerts =
    filter === "all" ? allAlerts : allAlerts.filter((a) => a.type === filter);

  const alertCounts = {
    critical: allAlerts.filter((a) => a.type === "critical").length,
    warning: allAlerts.filter((a) => a.type === "warning").length,
    notification: allAlerts.filter((a) => a.type === "notification").length,
  };

  const unreadCounts = {
    critical: allAlerts.filter((a) => a.type === "critical" && !a.isRead)
      .length,
    warning: allAlerts.filter((a) => a.type === "warning" && !a.isRead).length,
    notification: allAlerts.filter(
      (a) => a.type === "notification" && !a.isRead
    ).length,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Alerts Center</h1>
        <p className="text-slate-400 mt-1">Monitor and manage system alerts</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Critical */}
        <div
          className={`bg-slate-800 rounded-lg p-4 border border-slate-700 cursor-pointer hover:border-danger ${
            filter === "critical" ? "ring-2 ring-danger" : ""
          }`}
          onClick={() => setFilter(filter === "critical" ? "all" : "critical")}
        >
          <div className="flex justify-between items-center">
            <h2 className="font-medium">Too Low (&lt;18°C)</h2>
            <div className="text-danger">
              <AlertCircle size={20} />
            </div>
          </div>
          <p className="mt-4 text-3xl font-bold text-danger">
            {alertCounts.critical}
          </p>
          <p className="text-sm text-slate-400">{unreadCounts.critical} read</p>
        </div>

        {/* Normal */}
        <div
          className={`bg-slate-800 rounded-lg p-4 border border-slate-700 cursor-pointer hover:border-info ${
            filter === "notification" ? "ring-2 ring-info" : ""
          }`}
          onClick={() =>
            setFilter(filter === "notification" ? "all" : "notification")
          }
        >
          <div className="flex justify-between items-center">
            <h2 className="font-medium">Normal (18-30°C)</h2>
            <div className="text-info">
              <Info size={20} />
            </div>
          </div>
          <p className="mt-4 text-3xl font-bold text-info">
            {alertCounts.notification}
          </p>
          <p className="text-sm text-slate-400">
            {unreadCounts.notification} read
          </p>
        </div>

        {/* Warning */}
        <div
          className={`bg-slate-800 rounded-lg p-4 border border-slate-700 cursor-pointer hover:border-warning ${
            filter === "warning" ? "ring-2 ring-warning" : ""
          }`}
          onClick={() => setFilter(filter === "warning" ? "all" : "warning")}
        >
          <div className="flex justify-between items-center">
            <h2 className="font-medium">Too High (&gt;30°C)</h2>
            <div className="text-warning">
              <AlertTriangle size={20} />
            </div>
          </div>
          <p className="mt-4 text-3xl font-bold text-warning">
            {alertCounts.warning}
          </p>
          <p className="text-sm text-slate-400">{unreadCounts.warning} read</p>
        </div>
      </div>

      {/* Alerts List */}
      <div className="bg-slate-800 rounded-lg border border-slate-700">
        <div className="p-4 border-b border-slate-700">
          <h2 className="text-lg font-medium">Recent Alerts</h2>
        </div>

        <div className="divide-y divide-slate-700">
          {filteredAlerts.length ? (
            filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-4 ${alertTypeStyles[alert.type].bg}`}
              >
                <div className="flex gap-3">
                  <div className={alertTypeStyles[alert.type].text}>
                    {alertTypeStyles[alert.type].icon}
                  </div>
                  <div>
                    <p className="text-white font-medium">{alert.message}</p>
                    <p className="text-sm text-slate-400">
                      {formatAlertTime(alert.timestamp)}
                    </p>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="p-8 text-center text-slate-400">
              No alerts found
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AlertsPage;
