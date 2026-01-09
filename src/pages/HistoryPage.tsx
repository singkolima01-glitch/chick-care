import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Calendar, Filter } from "lucide-react";

import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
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

type HistoryItem = {
  id: string;
  temperature: number;
  humidity: number;
  timestamp: Date;
  eventType: string;
  message: string;
  location: string;
  severity: "critical" | "warning" | "normal";
};

const HistoryPage = () => {
  const [historyData, setHistoryData] = useState<HistoryItem[]>([]);
  const [filter, setFilter] = useState("all");

  const [currentPage, setCurrentPage] = useState(0);
  const pageSize = 20;

  useEffect(() => {
    async function fetchHistory() {
      try {
        const q = query(
          collection(db, "sensor_readings"),
          orderBy("timestamp", "desc"),
          limit(200) // fetch recent 200 to allow client-side pagination
        );

        const snap = await getDocs(q);

        const data: HistoryItem[] = [];

        snap.forEach((doc) => {
          const d = doc.data();

          // Normalize temperature value from various Firestore representations
          let temp = 0;
          if (d.temperature == null) {
            temp = 0;
          } else if (typeof d.temperature === "number") {
            temp = d.temperature;
          } else if (
            typeof d.temperature === "string" &&
            !isNaN(Number(d.temperature))
          ) {
            temp = Number(d.temperature);
          } else if (typeof d.temperature === "object") {
            if (d.temperature.doubleValue != null)
              temp = Number(d.temperature.doubleValue);
            else if (d.temperature.integerValue != null)
              temp = Number(d.temperature.integerValue);
            else if (typeof d.temperature.toNumber === "function")
              temp = d.temperature.toNumber();
          }

          // Normalize humidity value
          let hum = 0;
          if (d.humidity == null) {
            hum = 0;
          } else if (typeof d.humidity === "number") {
            hum = d.humidity;
          } else if (
            typeof d.humidity === "string" &&
            !isNaN(Number(d.humidity))
          ) {
            hum = Number(d.humidity);
          } else if (typeof d.humidity === "object") {
            if (d.humidity.doubleValue != null)
              hum = Number(d.humidity.doubleValue);
            else if (d.humidity.integerValue != null)
              hum = Number(d.humidity.integerValue);
            else if (typeof d.humidity.toNumber === "function")
              hum = d.humidity.toNumber();
          }

          // Normalize timestamp to JS Date
          let time = new Date();
          if (d.timestamp == null) {
            time = new Date();
          } else if (typeof d.timestamp === "object") {
            // Firestore Timestamp object
            if (typeof d.timestamp.toDate === "function") {
              time = d.timestamp.toDate();
            } else if (d.timestamp.seconds != null) {
              time = new Date(
                Number(d.timestamp.seconds) * 1000 +
                  Number(d.timestamp.nanoseconds || 0) / 1000000
              );
            } else if (d.timestamp.timestampValue) {
              time = new Date(d.timestamp.timestampValue);
            }
          } else if (typeof d.timestamp === "number") {
            time = new Date(d.timestamp);
          } else if (typeof d.timestamp === "string") {
            // ISO string
            time = new Date(d.timestamp);
          }

          // Generate automatic severity based on temperature/humidity logic
          let severity: "critical" | "warning" | "normal" = "normal";
          let eventType = "Sensor Reading";
          let message = `Temp: ${temp}°C, Humidity: ${hum}%`;

          if (temp >= 40) {
            severity = "critical";
            eventType = "High Temperature Alert";
            message = "Critical temperature detected!";
          } else if (temp >= 35) {
            severity = "warning";
            eventType = "Temperature Warning";
            message = "Temperature is rising above normal range.";
          }

          data.push({
            id: doc.id,
            temperature: temp,
            humidity: hum,
            timestamp: time,
            eventType,
            message,
            location: "Chicken Coop A1",
            severity,
          });
        });

        setHistoryData(data);
      } catch (err) {
        console.error("Error fetching history:", err);
      }
    }

    fetchHistory();
  }, []);

  // reset page when filter or data changes
  useEffect(() => {
    setCurrentPage(0);
  }, [filter, historyData.length]);

  const filteredData =
    filter === "all"
      ? historyData
      : historyData.filter((item) => item.severity === filter);

  // Pagination calculations
  const totalPages = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const paginatedData = filteredData.slice(
    currentPage * pageSize,
    currentPage * pageSize + pageSize
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">History</h1>
        <p className="text-slate-400 mt-1">
          View and analyze historical sensor events
        </p>
      </div>

      {/* Filter Controls */}
      <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center">
            <Filter size={18} className="mr-2 text-slate-400" />
            <span className="mr-2">Filter by:</span>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="bg-slate-700 border border-slate-600 rounded px-2 py-1 text-sm"
            >
              <option value="all">All Events</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="normal">Normal</option>
            </select>
          </div>

          <div className="flex items-center">
            <Calendar size={18} className="mr-2 text-slate-400" />
            <span className="mr-2">Date Range:</span>
            <select className="bg-slate-700 border border-slate-600 rounded px-2 py-1 text-sm">
              <option>Today</option>
              <option>Last 7 Days</option>
              <option>Last 30 Days</option>
              <option>Custom Range</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-800 rounded-lg border border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-700 text-slate-300">
              <tr>
                <th className="py-3 px-4 text-left">Timestamp</th>
                <th className="py-3 px-4 text-left">Event Type</th>
                <th className="py-3 px-4 text-left">Message</th>
                <th className="py-3 px-4 text-left">Location</th>
                <th className="py-3 px-4 text-left">Severity</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-700">
              {paginatedData.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-700/50 transition-colors"
                >
                  <td className="py-3 px-4 text-slate-300">
                    {format(item.timestamp, "MMM dd, yyyy HH:mm:ss")}
                  </td>
                  <td className="py-3 px-4">{item.eventType}</td>
                  <td className="py-3 px-4">{item.message}</td>
                  <td className="py-3 px-4">{item.location}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-1 rounded-full text-xs ${
                        item.severity === "critical"
                          ? "bg-danger/20 text-danger"
                          : item.severity === "warning"
                          ? "bg-warning/20 text-warning"
                          : "bg-info/20 text-info"
                      }`}
                    >
                      {item.severity.charAt(0).toUpperCase() +
                        item.severity.slice(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-700 flex flex-col sm:flex-row justify-between items-center gap-3">
          <div className="text-sm text-slate-400">
            Showing <span className="text-white">{paginatedData.length}</span>{" "}
            of <span className="text-white">{filteredData.length}</span> events
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              disabled={currentPage <= 0}
              className="px-3 py-1 bg-slate-700 text-slate-200 rounded disabled:opacity-50"
            >
              Prev
            </button>

            <div className="text-sm text-slate-300">
              Page <span className="text-white">{currentPage + 1}</span> of{" "}
              <span className="text-white">{totalPages}</span>
            </div>

            <button
              onClick={() =>
                setCurrentPage((p) => Math.min(totalPages - 1, p + 1))
              }
              disabled={currentPage >= totalPages - 1}
              className="px-3 py-1 bg-slate-700 text-slate-200 rounded disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HistoryPage;
