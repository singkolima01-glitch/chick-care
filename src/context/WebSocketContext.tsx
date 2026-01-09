import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useAlertStore } from "../stores/alertStore";

/* ---------- Types (AMG8833 only) ---------- */
export interface AMG8833Data {
  sensorType: "AMG8833";
  grid: number[][];
  minTemp: number;
  maxTemp: number;
  averageTemp: number;
  environmentTemp: number;
  timestamp: number;
}

export interface MLX90640Data {
  sensorType: "MLX90640";
  pixels: number[];
  minTemp: number;
  maxTemp: number;
  averageTemp: number;
  timestamp: number;
  // New chick detection fields with smoothing
  detection?: {
    chicksDetected: boolean;
    chickCount: number;
    avgChickTemp: number;
    movementDetected: boolean;
    confidence: number;
  };
  health?: {
    status: string;
    healthyChicks: number;
    unhealthyChicks: number;
  };
  // Smoothed detection for stable display
  smoothedDetection?: {
    chicksDetected: boolean;
    chickCount: number;
    avgChickTemp: number;
    movementDetected: boolean;
    confidence: number;
    healthStatus: string;
    healthyChicks: number;
    unhealthyChicks: number;
    lastUpdate: number;
  };
}

export type ThermalData = AMG8833Data | MLX90640Data;

interface WebSocketContextType {
  isConnected: boolean;
  amg8833Data: AMG8833Data | null;
  mlx90640Data: MLX90640Data | null;
  environmentTemp: number;
  hasRealData: boolean;
  currentBrightness: number | null;
  currentBrightnessZone1: number | null;
  currentBrightnessZone2: number | null;
  connect: () => void;
  disconnect: () => void;
  lastError: string | null;
  lastRawMessage: string | null;
  wsRef: React.MutableRefObject<WebSocket | null>;
  sendBrightnessToDevice: (b: number) => Promise<boolean>;
  sendRequest: (payload: Record<string, any>) => boolean;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

/* ---------- Provider ---------- */
export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { addAlert } = useAlertStore();

  // State
  const [isConnected, setIsConnected] = useState(false);
  const [amg8833Data, setAMG8833Data] = useState<AMG8833Data | null>(null);
  const [mlx90640Data, setMLX90640Data] = useState<MLX90640Data | null>(null);
  const [environmentTemp, setEnvironmentTemp] = useState<number>(25.0);
  const [hasRealData, setHasRealData] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastRawMessage, setLastRawMessage] = useState<string | null>(null);
  const [currentBrightness, setCurrentBrightness] = useState<number | null>(null);
  const [currentBrightnessZone1, setCurrentBrightnessZone1] = useState<number | null>(null);
  const [currentBrightnessZone2, setCurrentBrightnessZone2] = useState<number | null>(null);

  // Client-side smoothing for stable chick detection display
  const smoothedDetectionRef = useRef<{
    chicksDetected: boolean;
    chickCount: number;
    avgChickTemp: number;
    movementDetected: boolean;
    confidence: number;
    healthStatus: string;
    healthyChicks: number;
    unhealthyChicks: number;
    lastUpdate: number;
  } | null>(null);

  // Smooth chick detection results for stable user experience
  const smoothChickDetection = (newDetection: any, newHealth: any) => {
    const now = Date.now();
    const SMOOTHING_FACTOR = 0.3; // How much new data influences the smoothed result (0-1)

    if (!smoothedDetectionRef.current) {
      // Initialize with first detection
      smoothedDetectionRef.current = {
        chicksDetected: newDetection?.chicksDetected || false,
        chickCount: newDetection?.chickCount || 0,
        avgChickTemp: newDetection?.avgChickTemp || 0,
        movementDetected: newDetection?.movementDetected || false,
        confidence: newDetection?.confidence || 0,
        healthStatus: newHealth?.status || "NO_CHICKS",
        healthyChicks: newHealth?.healthyChicks || 0,
        unhealthyChicks: newHealth?.unhealthyChicks || 0,
        lastUpdate: now,
      };
    } else {
      // Smooth the values
      const current = smoothedDetectionRef.current;
      current.chicksDetected = newDetection?.chicksDetected ?? current.chicksDetected;
      current.chickCount = Math.round(current.chickCount * (1 - SMOOTHING_FACTOR) + (newDetection?.chickCount || 0) * SMOOTHING_FACTOR);
      current.avgChickTemp = current.avgChickTemp * (1 - SMOOTHING_FACTOR) + (newDetection?.avgChickTemp || current.avgChickTemp) * SMOOTHING_FACTOR;
      current.movementDetected = newDetection?.movementDetected ?? current.movementDetected;
      current.confidence = Math.round(current.confidence * (1 - SMOOTHING_FACTOR) + (newDetection?.confidence || 0) * SMOOTHING_FACTOR);
      current.healthStatus = newHealth?.status || current.healthStatus;
      current.healthyChicks = Math.round(current.healthyChicks * (1 - SMOOTHING_FACTOR) + (newHealth?.healthyChicks || 0) * SMOOTHING_FACTOR);
      current.unhealthyChicks = Math.round(current.unhealthyChicks * (1 - SMOOTHING_FACTOR) + (newHealth?.unhealthyChicks || 0) * SMOOTHING_FACTOR);
      current.lastUpdate = now;
    }

    return { ...smoothedDetectionRef.current };
  };

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const backoffRef = useRef<number>(1000); // exponential backoff base

  // Candidate URLs: keep the relay IP first if you know it
  // You can edit this to match the IP printed by your relay server console.
  const candidateUrls = [
    "ws://192.168.1.3:8083", // original relay IP (confirmed from relay.js startup logs)
    "ws://localhost:8083",
    "ws://192.168.1.12:8083"
  ];

  // Cleanly close current WS
  const cleanupCurrent = () => {
    if (wsRef.current) {
      try { wsRef.current.onopen = null; wsRef.current.onmessage = null; wsRef.current.onerror = null; wsRef.current.onclose = null; } catch {}
      try { wsRef.current.close(); } catch {}
      wsRef.current = null;
    }
    setIsConnected(false);
  };

  // Connect attempt to a single URL (returns true if connected)
  const attemptConnect = (url: string): Promise<boolean> => {
    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(url);
        let settled = false;

        const onOpen = () => {
          if (settled) return;
          settled = true;
          console.log(`[WebSocket] Connected to ${url}`);
          wsRef.current = ws;
          setIsConnected(true);
          setLastError(null);
          backoffRef.current = 1000; // reset backoff on success
          toast.success("Connected to thermal sensor");
          // install runtime handlers
          ws.onmessage = handleWSMessage;
          ws.onclose = handleWSClose;
          ws.onerror = handleWSError;
          resolve(true);
        };

        const onError = () => {
          if (settled) return;
          settled = true;
          console.warn(`[WebSocket] Error connecting to ${url}`);
          try { ws.close(); } catch {}
          resolve(false);
        };

        const onClose = () => {
          if (settled) return;
          settled = true;
          console.warn(`[WebSocket] Closed during connect to ${url}`);
          resolve(false);
        };

        // Timeout for the connection attempt
        const t = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          console.warn(`[WebSocket] Timeout connecting to ${url}`);
          try { ws.close(); } catch {}
          resolve(false);
        }, 3500);

        ws.onopen = () => { clearTimeout(t); onOpen(); };
        ws.onerror = () => { clearTimeout(t); onError(); };
        ws.onclose = () => { clearTimeout(t); onClose(); };
      } catch (err) {
        console.error("[WebSocket] attemptConnect threw:", err);
        resolve(false);
      }
    });
  };

  // Connect loop across candidate URLs (tries each once per cycle)
  const connect = async () => {
    // If already connected, noop
    if (wsRef.current && wsRef.current.readyState === 1) return;

    cleanupCurrent();
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null; }

    console.log("[WebSocket] Starting connect sequence:", candidateUrls);
    let ok = false;
    for (const url of candidateUrls) {
      // try sequentially
      // eslint-disable-next-line no-await-in-loop
      const success = await attemptConnect(url);
      if (success) { ok = true; break; }
    }

    if (!ok) {
      const errMsg = `Unable to connect to any WebSocket server. Tried: ${candidateUrls.join(", ")}`;
      console.error(errMsg);
      setLastError(errMsg);
      setIsConnected(false);
      toast.error("Unable to connect to relay server. Check PC IP and firewall.");
      // schedule reconnect using exponential backoff
      const backoff = backoffRef.current;
      reconnectTimerRef.current = window.setTimeout(() => {
        backoffRef.current = Math.min(backoffRef.current * 1.8, 30000);
        connect();
      }, backoff);
    }
  };

  // Message handler (process pushed messages from relay)
  const handleWSMessage = async (ev: MessageEvent) => {
    try {
      let raw: string;
      if (typeof ev.data === "string") raw = ev.data;
      else if (ev.data instanceof Blob) raw = await ev.data.text();
      else if (ev.data instanceof ArrayBuffer) raw = new TextDecoder().decode(ev.data);
      else raw = String(ev.data);

      setLastRawMessage(raw);
      // ignore non-data relay protocol messages (relay_hello etc)
      if (raw.includes('"type":"relay_hello"') || raw.includes('"type":"relay_status"')) return;

      let parsed: any;
      try { parsed = JSON.parse(raw); } catch {
        console.warn("[WebSocket] Received non-JSON or malformed message");
        return;
      }

      console.log("[WebSocket] Received message type:", parsed.sensorType, "pixels length:", parsed.pixels?.length);

      console.log("[WebSocket] Received message:", parsed);

      // Handle brightness feedback (multi-zone support)
      if (parsed.type === 'brightness' || parsed.type === 'dimmer') {
        const brightness = parsed.value;
        const zone = parsed.zone || 'zone1'; // Default to zone1
        if (typeof brightness === 'number') {
          setCurrentBrightness(brightness);
          if (zone === 'zone1') {
            setCurrentBrightnessZone1(brightness);
          } else if (zone === 'zone2') {
            setCurrentBrightnessZone2(brightness);
          }
          console.log(`[WebSocket] Brightness updated: ${zone}=${brightness}%`);
        }
      }

      // Expect the relay to push normalized AMG object:
      // { sensorType: 'AMG8833', grid: [[...8],...8], minTemp, maxTemp, averageTemp, environmentTemp, timestamp }
      if (parsed.sensorType === "AMG8833" && Array.isArray(parsed.grid)) {
        const grid = parsed.grid;
        // validate 8x8
        if (grid.length === 8 && grid.every((r: any) => Array.isArray(r) && r.length === 8)) {
          const flat = grid.flat();
          const valid = flat.every((v: any) => typeof v === "number" && isFinite(v));
          if (!valid) {
            console.warn("[WebSocket] AMG grid contains invalid values");
            return;
          }
          const minTemp = typeof parsed.minTemp === "number" ? parsed.minTemp : Math.min(...flat);
          const maxTemp = typeof parsed.maxTemp === "number" ? parsed.maxTemp : Math.max(...flat);
          const avgTemp = typeof parsed.averageTemp === "number" ? parsed.averageTemp : (flat.reduce((a: number,b: number)=>a+b,0)/64);
          const envTemp = typeof parsed.environmentTemp === "number" ? parsed.environmentTemp : environmentTemp;

          const amg: AMG8833Data = {
            sensorType: "AMG8833",
            grid,
            minTemp,
            maxTemp,
            averageTemp: avgTemp,
            environmentTemp: envTemp,
            timestamp: parsed.timestamp || Date.now(),
          };

          setAMG8833Data(amg);
          setEnvironmentTemp(envTemp);
          setHasRealData(true);

          // add alert if necessary
          if (maxTemp > 40) {
            // find hotspot cell
            let maxVal = -Infinity, rIdx = 0, cIdx = 0;
            for (let r = 0; r < 8; r++) {
              for (let c = 0; c < 8; c++) {
                if (grid[r][c] > maxVal) { maxVal = grid[r][c]; rIdx = r; cIdx = c; }
              }
            }
            const sectorId = `${String.fromCharCode(65 + rIdx)}${cIdx + 1}`;
            addAlert({ type: "critical", message: `High temperature in sector ${sectorId}`, sectorId, value: maxVal });
            toast.error(`Critical: High temp in sector ${sectorId}`);
          }
        } else {
          console.warn("[WebSocket] AMG grid shape invalid (not 8x8)");
        }
      }

      // Handle MLX90640 data
      if (parsed.sensorType === "MLX90640" && Array.isArray(parsed.pixels)) {
        console.log("[WebSocket] Processing MLX90640 data, pixels length:", parsed.pixels.length);
        const pixels = parsed.pixels;
        if (pixels.length === 32 * 24) {
          const valid = pixels.every((v: any) => typeof v === "number" && isFinite(v));
          console.log("[WebSocket] MLX pixels validation:", valid ? "PASSED" : "FAILED");
          if (!valid) {
            console.warn("[WebSocket] MLX pixels contain invalid values");
            return;
          }
          const minTemp = typeof parsed.minTemp === "number" ? parsed.minTemp : Math.min(...pixels);
          const maxTemp = typeof parsed.maxTemp === "number" ? parsed.maxTemp : Math.max(...pixels);
          const avgTemp = typeof parsed.averageTemp === "number" ? parsed.averageTemp : (pixels.reduce((a: number, b: number) => a + b, 0) / pixels.length);

          console.log("[WebSocket] MLX temperatures - min:", minTemp.toFixed(2), "max:", maxTemp.toFixed(2), "avg:", avgTemp.toFixed(2));

          const mlx: MLX90640Data = {
            sensorType: "MLX90640",
            pixels,
            minTemp,
            maxTemp,
            averageTemp: avgTemp,
            timestamp: Date.now(), // Always use current time when message is received
            // Include detection data if available
            detection: parsed.detection ? {
              chicksDetected: parsed.detection.chicksDetected || false,
              chickCount: parsed.detection.chickCount || 0,
              avgChickTemp: parsed.detection.avgChickTemp || 0,
              movementDetected: parsed.detection.movementDetected || false,
              confidence: parsed.detection.confidence || 0,
            } : undefined,
            // Include health data if available
            health: parsed.health ? {
              status: parsed.health.status || "UNKNOWN",
              healthyChicks: parsed.health.healthyChicks || 0,
              unhealthyChicks: parsed.health.unhealthyChicks || 0,
            } : undefined,
            // Include smoothed detection for stable display
            smoothedDetection: parsed.detection ? smoothChickDetection(parsed.detection, parsed.health) : undefined,
          };

          console.log("[WebSocket] Setting MLX90640 data:", mlx);
          setMLX90640Data(mlx);
          setHasRealData(true);
          console.log("[WebSocket] MLX90640 data updated");
        } else {
          console.warn("[WebSocket] MLX pixels length invalid (not 768)");
        }
      }

    } catch (err) {
      console.error("[WebSocket] Error processing message:", err);
      setLastError(String(err));
    }
  };

  // On-close handler
  const handleWSClose = (ev: CloseEvent) => {
    console.warn("[WebSocket] Connection closed:", ev.code, ev.reason);
    cleanupCurrent();
    setLastError("Disconnected from relay");
    toast.error("Disconnected from thermal sensor");
    // attempt reconnect after a short delay
    reconnectTimerRef.current = window.setTimeout(() => {
      connect();
    }, 2000);
  };

  // On-error handler
  const handleWSError = (ev: Event | ErrorEvent) => {
    console.error("[WebSocket] Runtime error:", ev);
    setLastError("WebSocket runtime error");
  };

  // Public send helpers
  const sendBrightnessToDevice = async (b: number): Promise<boolean> => {
    try {
      const val = Math.max(0, Math.min(100, Math.round(b)));
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: "brightness", value: val }));
        return true;
      }
      return false;
    } catch (err) {
      console.error("sendBrightnessToDevice failed:", err);
      return false;
    }
  };

  const sendRequest = (payload: Record<string, any>): boolean => {
    try {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify(payload));
        return true;
      }
      return false;
    } catch (err) {
      console.error("sendRequest failed:", err);
      return false;
    }
  };

  // Disconnect and cleanup
  const disconnect = () => {
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null; }
    cleanupCurrent();
    setLastError(null);
    setHasRealData(false);
    setAMG8833Data(null);
    setMLX90640Data(null);
  };

  // Auto-connect on mount
  useEffect(() => {
    connect();
    return () => { disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <WebSocketContext.Provider value={{
      isConnected,
      amg8833Data,
      mlx90640Data,
      environmentTemp,
      hasRealData,
      currentBrightness,
      currentBrightnessZone1,
      currentBrightnessZone2,
      connect,
      disconnect,
      lastError,
      lastRawMessage,
      wsRef,
      sendBrightnessToDevice,
      sendRequest,
    }}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => {
  const ctx = useContext(WebSocketContext);
  if (!ctx) throw new Error("useWebSocket must be used inside provider");
  return ctx;
};

export default WebSocketProvider;
