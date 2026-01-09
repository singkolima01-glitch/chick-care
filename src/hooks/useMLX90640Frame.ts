import { useEffect, useState } from "react";
import { useWebSocket } from "../context/WebSocketContext";

// Hook: return the latest MLX90640 data object from the WebSocket context
export function useMLX90640Frame() {
  const { mlx90640Data } = useWebSocket();
  const [mlxData, setMlxData] = useState<any>(null);

  useEffect(() => {
    console.log('[useMLX90640Frame] MLX90640 data updated:', mlx90640Data ? {
      sensorType: mlx90640Data.sensorType,
      pixelCount: mlx90640Data.pixels?.length,
      minTemp: mlx90640Data.minTemp,
      maxTemp: mlx90640Data.maxTemp,
      averageTemp: mlx90640Data.averageTemp
    } : 'null');
    setMlxData(mlx90640Data);
  }, [mlx90640Data]);

  return mlxData;
}
