import { Bell, LogOut } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import { useAlertStore } from "../../stores/alertStore";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  Unsubscribe,
} from "firebase/firestore";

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

const TOO_LOW_THRESHOLD = 18;
const TOO_HIGH_THRESHOLD = 30;

const TopBar = () => {
  const navigate = useNavigate();
  const { logout } = useAuthStore();
  const { alerts } = useAlertStore();

  const [showNotifications, setShowNotifications] = useState(false);
  const [sensorAlerts, setSensorAlerts] = useState<
    Array<{
      id: string;
      type: "critical" | "warning" | "notification";
      message: string;
      timestamp: Date;
      isRead: boolean;
    }>
  >([]);

  const listenerRef = useRef<Unsubscribe | null>(null);

  // Setup Firestore real-time listener
  useEffect(() => {
    const q = query(
      collection(db, "sensor_readings"),
      orderBy("timestamp", "desc"),
      limit(50)
    );

    listenerRef.current = onSnapshot(q, (snapshot) => {
      const readings: typeof sensorAlerts = [];

      snapshot.forEach((doc) => {
        const data = doc.data();

        let temp = 0;
        if (typeof data.temperature === "number") temp = data.temperature;
        else if (typeof data.temperature === "string")
          temp = Number(data.temperature);
        else if (data.temperature?.toNumber) temp = data.temperature.toNumber();

        let alertType: "critical" | "warning" | "notification" = "notification";
        if (temp < TOO_LOW_THRESHOLD) alertType = "critical";
        else if (temp > TOO_HIGH_THRESHOLD) alertType = "warning";

        readings.push({
          id: `sensor-${doc.id}`,
          type: alertType,
          message: `Temperature: ${temp}°C, Humidity: ${data.humidity ?? 0}%`,
          timestamp: data.timestamp?.toDate?.() || new Date(),
          isRead: false,
        });
      });

      setSensorAlerts(readings);
    });

    return () => {
      if (listenerRef.current) listenerRef.current();
    };
  }, []);

  // Combine global alerts + sensor alerts for display
  const allAlerts = [...alerts, ...sensorAlerts];

  // Limit to 5 for dropdown display
  const displayAlerts = allAlerts.slice(0, 5);

  // Calculate abnormal alert count (critical/warning) that are *unread* only
  const abnormalAlertCount =
    alerts.filter(
      (a) => !a.isRead && (a.type === "critical" || a.type === "warning")
    ).length +
    sensorAlerts.filter(
      (a) => !a.isRead && (a.type === "critical" || a.type === "warning")
    ).length;

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="bg-slate-800 border-b border-slate-700 px-4 py-2 flex items-center justify-between">
      <h1 className="text-xl font-semibold text-white">
        Chick Thermal Monitoring System
      </h1>

      <div className="flex items-center space-x-4">
        <div className="relative">
          <button
            className="p-2 rounded-full hover:bg-slate-700 relative"
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label="Toggle notifications"
          >
            <Bell size={20} />
            {abnormalAlertCount > 0 && (
              <span className="absolute top-0 right-0 bg-danger text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                {abnormalAlertCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-slate-800 shadow-lg rounded-md border border-slate-700 z-50">
              <div className="p-3 border-b border-slate-700 flex justify-between items-center">
                <h3 className="font-medium">Notifications</h3>
              </div>
              <div className="max-h-96 overflow-y-auto">
                {displayAlerts.length === 0 ? (
                  <div className="p-4 text-center text-slate-400">
                    No notifications
                  </div>
                ) : (
                  displayAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`p-3 border-b border-slate-700 ${
                        !alert.isRead ? "bg-slate-700/30" : ""
                      }`}
                    >
                      <div className="flex items-start">
                        <div
                          className={`
                          w-2 h-2 mt-1.5 mr-2 rounded-full flex-shrink-0
                          ${
                            alert.type === "critical"
                              ? "bg-danger"
                              : alert.type === "warning"
                              ? "bg-warning"
                              : "bg-info"
                          }
                        `}
                        />
                        <div>
                          <p className="text-sm">{alert.message}</p>
                          <p className="text-xs text-slate-400 mt-1">
                            {new Date(alert.timestamp).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="p-2 border-t border-slate-700 text-center">
                <button
                  onClick={() => {
                    setShowNotifications(false);
                    navigate("/alerts");
                  }}
                  className="text-sm text-primary hover:underline"
                >
                  View all notifications
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          className="p-2 rounded-full hover:bg-slate-700 text-danger-light"
          onClick={handleLogout}
          aria-label="Logout"
        >
          <LogOut size={20} />
        </button>
      </div>
    </div>
  );
};

export default TopBar;
