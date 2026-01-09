import { useEffect, useRef, useState } from 'react';
import { ThermalData } from '../../context/WebSocketContext';

interface ThermalVisualizationProps {
  data: ThermalData | null;
  size?: number;
  sensorType: 'AMG8833' | 'MLX90640';
}

// Enhanced bilinear interpolation with smoothing
const bilinearInterpolation = (
  grid: number[][],
  x: number,
  y: number,
  width: number,
  height: number
): number => {
  // Get the four nearest grid points with bounds checking
  const x1 = Math.max(0, Math.min(Math.floor(x), width - 2));
  const x2 = Math.max(0, Math.min(Math.ceil(x), width - 1));
  const y1 = Math.max(0, Math.min(Math.floor(y), height - 2));
  const y2 = Math.max(0, Math.min(Math.ceil(y), height - 1));

  // Get the four temperatures with fallback
  const q11 = grid[y1]?.[x1] ?? 0;
  const q12 = grid[y2]?.[x1] ?? 0;
  const q21 = grid[y1]?.[x2] ?? 0;
  const q22 = grid[y2]?.[x2] ?? 0;

  // Calculate interpolation weights
  const wx = Math.max(0, Math.min(1, x - x1));
  const wy = Math.max(0, Math.min(1, y - y1));

  // Perform bilinear interpolation
  const top = q11 * (1 - wx) + q21 * wx;
  const bottom = q12 * (1 - wx) + q22 * wx;
  return top * (1 - wy) + bottom * wy;
};

// Gaussian smoothing function
const gaussianSmooth = (grid: number[][], kernelSize: number = 3): number[][] => {
  const height = grid.length;
  const width = grid[0]?.length || 0;
  const result: number[][] = Array(height).fill(0).map(() => Array(width).fill(0));

  const sigma = kernelSize / 6; // Standard deviation
  const kernel: number[][] = [];

  // Generate Gaussian kernel
  for (let i = 0; i < kernelSize; i++) {
    kernel[i] = [];
    for (let j = 0; j < kernelSize; j++) {
      const x = i - Math.floor(kernelSize / 2);
      const y = j - Math.floor(kernelSize / 2);
      kernel[i][j] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
    }
  }

  // Normalize kernel
  const sum = kernel.flat().reduce((a, b) => a + b, 0);
  for (let i = 0; i < kernelSize; i++) {
    for (let j = 0; j < kernelSize; j++) {
      kernel[i][j] /= sum;
    }
  }

  // Apply convolution
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let weightSum = 0;

      for (let ky = 0; ky < kernelSize; ky++) {
        for (let kx = 0; kx < kernelSize; kx++) {
          const py = y + ky - Math.floor(kernelSize / 2);
          const px = x + kx - Math.floor(kernelSize / 2);

          if (py >= 0 && py < height && px >= 0 && px < width) {
            sum += grid[py][px] * kernel[ky][kx];
            weightSum += kernel[ky][kx];
          }
        }
      }

      result[y][x] = weightSum > 0 ? sum / weightSum : grid[y][x];
    }
  }

  return result;
};

const ThermalVisualization = ({ data, size = 400, sensorType }: ThermalVisualizationProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [colorbarMin, setColorbarMin] = useState<string | null>(null);
  const [colorbarMax, setColorbarMax] = useState<string | null>(null);

  // Calculate grid dimensions at component level
  const gridWidth = data?.sensorType === 'AMG8833' ? 8 : 32;
  const gridHeight = data?.sensorType === 'AMG8833' ? 8 : 24;
  
  // Debug logging with enhanced MLX90640 details
  useEffect(() => {
    if (data && data.sensorType === sensorType) {
      const debugInfo: Record<string, unknown> = {
        sensorType: data.sensorType,
        pixelCount: (data as { pixels?: unknown[]; grid?: unknown[] }).pixels?.length || (data as { pixels?: unknown[]; grid?: unknown[] }).grid?.length,
        minTemp: (data as { minTemp?: number }).minTemp,
        maxTemp: (data as { maxTemp?: number }).maxTemp,
        averageTemp: (data as { averageTemp?: number }).averageTemp
      };

      if (data.sensorType === 'MLX90640') {
        debugInfo.expectedPixels = 32 * 24;
        debugInfo.actualPixels = (data as { pixels?: unknown[] }).pixels?.length;
        debugInfo.pixelValidation = (data as { pixels?: unknown[] }).pixels?.length === 768 ? 'VALID' : 'INVALID';
      }

      console.log(`[ThermalVisualization] ${sensorType} data:`, debugInfo);
    } else if (data) {
      console.log(`[ThermalVisualization] Data type mismatch: expected ${sensorType}, got ${data.sensorType}`);
    } else {
      console.log(`[ThermalVisualization] ${sensorType} data: null`);
    }
  }, [data, sensorType]);
  
  // Get color for temperature using smooth heatmap gradient (blue → green → yellow → red)
  const getColorForTemperature = (temp: number, minTemp: number, maxTemp: number): [number, number, number] => {
    // Normalize temperature to 0-1 range
    const t = Math.max(0, Math.min(1, (temp - minTemp) / (maxTemp - minTemp)));

    // User-friendly thermal heatmap gradient with smooth transitions
    const stops: Array<{ pos: number; color: [number, number, number] }> = [
      { pos: 0.00, color: [0, 50, 150] },      // Deep blue (coldest)
      { pos: 0.20, color: [0, 100, 255] },     // Blue
      { pos: 0.40, color: [0, 255, 255] },     // Cyan
      { pos: 0.60, color: [0, 255, 100] },     // Green-cyan
      { pos: 0.75, color: [150, 255, 0] },     // Yellow-green
      { pos: 0.85, color: [255, 200, 0] },     // Orange-yellow
      { pos: 1.00, color: [255, 0, 0] }        // Red (hottest)
    ];

    // Find surrounding stops for interpolation
    let lower = stops[0];
    let upper = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (t >= stops[i].pos && t <= stops[i + 1].pos) {
        lower = stops[i];
        upper = stops[i + 1];
        break;
      }
    }

    // Linear interpolation between stops for smooth transitions
    const span = upper.pos - lower.pos || 1e-6;
    const f = (t - lower.pos) / span;
    const r = Math.round(lower.color[0] + (upper.color[0] - lower.color[0]) * f);
    const g = Math.round(lower.color[1] + (upper.color[1] - lower.color[1]) * f);
    const b = Math.round(lower.color[2] + (upper.color[2] - lower.color[2]) * f);
    return [r, g, b];
  };

  // Render when data changes
  useEffect(() => {
    console.log(`[ThermalVisualization] useEffect triggered, data:`, data ? {
      sensorType: data.sensorType,
      hasPixels: 'pixels' in data,
      hasGrid: 'grid' in data,
      pixelCount: (data as { pixels?: unknown[] }).pixels?.length,
      gridLength: (data as { grid?: unknown[] }).grid?.length
    } : 'null');

    const canvas = canvasRef.current;
    if (!canvas || !data || data.sensorType !== sensorType) {
      console.log(`[ThermalVisualization] Skipping render: canvas=${!!canvas}, data=${!!data}, sensorTypeMatch=${data?.sensorType === sensorType}`);
      return;
    }

    console.log(`[ThermalVisualization] Rendering frame for ${sensorType}`);

    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return;

    // Determine grid dimensions and target canvas size
    const canvasHeight = sensorType === 'MLX90640' ? Math.round(size * (24 / 32)) : size;

    canvas.width = size;
    canvas.height = canvasHeight;

    // Build 2D temp array with improved validation
    let tempData: number[][] = [];
    if (data.sensorType === 'AMG8833' && 'grid' in data) {
      tempData = data.grid as number[][];
    } else if (data.sensorType === 'MLX90640' && 'pixels' in data) {
      const pixels = data.pixels as number[];
      const expectedLength = gridWidth * gridHeight; // 32 * 24 = 768

      // Validate MLX90640 data integrity
      if (!pixels || pixels.length !== expectedLength) {
        console.error(`[ThermalVisualization] MLX90640 data validation failed: expected ${expectedLength} pixels, got ${pixels?.length || 0}`);
        ctx.fillStyle = 'rgba(255, 100, 100, 0.8)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffffff';
        ctx.font = '14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Invalid MLX90640 data`, canvas.width / 2, canvas.height / 2 - 10);
        ctx.fillText(`${pixels?.length || 0}/${expectedLength} pixels`, canvas.width / 2, canvas.height / 2 + 10);
        return;
      }

      // Convert 1D pixel array to 2D grid (row-major order)
      for (let r = 0; r < gridHeight; r++) {
        const row: number[] = [];
        for (let c = 0; c < gridWidth; c++) {
          const pixelIndex = r * gridWidth + c;
          const rawValue = pixels[pixelIndex];

          // MLX90640 temperature validation and conversion
          let tempValue: number;
          if (typeof rawValue === 'number' && isFinite(rawValue)) {
            // MLX90640 typically outputs temperatures in Celsius
            // Ensure reasonable temperature range (-40°C to 300°C)
            tempValue = Math.max(-40, Math.min(300, rawValue));
          } else {
            console.warn(`[ThermalVisualization] Invalid MLX90640 pixel at [${r},${c}]: ${rawValue}`);
            tempValue = 20; // Default room temperature for invalid pixels
          }

          row.push(tempValue);
        }
        tempData.push(row);
      }

      console.log(`[ThermalVisualization] MLX90640 processed ${pixels.length} pixels into ${gridHeight}x${gridWidth} grid`);
    } else {
      console.warn(`[ThermalVisualization] No valid temperature data for ${sensorType}:`, {
        hasGrid: 'grid' in data,
        hasPixels: 'pixels' in data,
        sensorType: data.sensorType
      });
      return;
    }

    // Apply Gaussian smoothing for better visual quality (consistent for both sensors)
    const smoothedData = gaussianSmooth(tempData, 3);

    // Compute min/max from raw data for accurate temperature representation
    let minTemp = Infinity;
    let maxTemp = -Infinity;
    let sumTemp = 0;
    let validCount = 0;
    const tempValues: number[] = []; // Store for statistics

    for (let r = 0; r < gridHeight; r++) {
      for (let c = 0; c < gridWidth; c++) {
        const t = tempData[r][c];
        if (isFinite(t) && t >= -40 && t <= 300) { // Valid temperature range for thermal sensors
          minTemp = Math.min(minTemp, t);
          maxTemp = Math.max(maxTemp, t);
          sumTemp += t;
          tempValues.push(t);
          validCount++;
        }
      }
    }

    if (validCount === 0) {
      console.warn(`[ThermalVisualization] No valid temperature values found for ${sensorType}`);
      ctx.fillStyle = 'rgba(100, 100, 100, 0.5)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = '16px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('No valid temperature data', canvas.width / 2, canvas.height / 2);
      return;
    }

    // Calculate accurate statistics
    const avgTemp = sumTemp / validCount;
    tempValues.sort((a, b) => a - b);
    const medianTemp = tempValues[Math.floor(tempValues.length / 2)];

    console.log(`[ThermalVisualization] ${sensorType} stats: min=${minTemp.toFixed(2)}°C, max=${maxTemp.toFixed(2)}°C, avg=${avgTemp.toFixed(2)}°C, median=${medianTemp.toFixed(2)}°C, valid=${validCount}/${gridWidth * gridHeight}`);

    // Use actual temperature range for accurate color mapping (no padding for precise representation)
    const actualMin = minTemp;
    const actualMax = maxTemp;

    // Update colorbar labels with actual temperatures (rounded to 1 decimal)
    try {
      setColorbarMin(actualMin.toFixed(1));
      setColorbarMax(actualMax.toFixed(1));
    } catch {
      // ignore
    }

    // Render ultra-smooth interpolated image with enhanced quality
    const outW = canvas.width;
    const outH = canvas.height;
    const img = ctx.createImageData(outW, outH);
    const dataBuf = img.data;

    // Use higher quality sampling for smoother results
    // Map canvas pixels to sensor grid coordinates accurately
    for (let y = 0; y < outH; y++) {
      // Map canvas Y coordinate to sensor grid Y coordinate (0 to gridHeight-1)
      const gy = (y / (outH - 1)) * (gridHeight - 1);
      for (let x = 0; x < outW; x++) {
        // Map canvas X coordinate to sensor grid X coordinate (0 to gridWidth-1)
        const gx = (x / (outW - 1)) * (gridWidth - 1);

        // Enhanced bilinear interpolation with bounds checking
        const tempVal = bilinearInterpolation(smoothedData, gx, gy, gridWidth, gridHeight);
        const [r, g, b] = getColorForTemperature(tempVal, actualMin, actualMax);
        const idx = (y * outW + x) * 4;
        dataBuf[idx] = r;
        dataBuf[idx + 1] = g;
        dataBuf[idx + 2] = b;
        dataBuf[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);

    // Draw subtle grid overlay (consistent density for both sensors)
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 0.5;

    // Use consistent grid overlay for both sensors
    const gridStep = 1;

    for (let r = gridStep; r < gridHeight; r += gridStep) {
      const yy = Math.round((r / gridHeight) * outH);
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(outW, yy); ctx.stroke();
    }
    for (let c = gridStep; c < gridWidth; c += gridStep) {
      const xx = Math.round((c / gridWidth) * outW);
      ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, outH); ctx.stroke();
    }

  }, [data, size, sensorType, gridWidth, gridHeight]);
  
  if (!data || data.sensorType !== sensorType) {
    return null; // Remove the black box - show nothing when no data
  }

  // Check if we have valid pixel data
  const hasValidData = (data.sensorType === 'AMG8833' && 'grid' in data && data.grid && data.grid.length > 0) ||
                       (data.sensorType === 'MLX90640' && 'pixels' in data && data.pixels && data.pixels.length > 0);
  if (!hasValidData) {
    return null; // Remove the black box - show nothing when data is invalid
  }

  const canvasHeight = sensorType === 'MLX90640' ? Math.round(size * (24 / 32)) : size; // MLX90640 has 4:3 aspect ratio
  
  return (
    <div className="relative group w-full max-w-2xl mx-auto">
      {/* Enhanced glow effect for human detection */}
      <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/10 via-purple-500/10 to-pink-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-700 blur-2xl rounded-2xl" />

      <div className="relative bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-700/70 shadow-3xl overflow-hidden">
        {/* Header with detection status */}
        <div className="bg-gradient-to-r from-slate-800/90 to-slate-900/90 border-b border-slate-700/50 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="relative">
                <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
                  <div className="w-5 h-5 bg-white rounded-lg opacity-90"></div>
                </div>
                <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-400 rounded-full border-2 border-slate-900 animate-pulse shadow-lg shadow-green-400/50"></div>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Thermal Imaging</h3>
                <p className="text-sm text-slate-400">
                  {sensorType === 'MLX90640' ? 'MLX90640 • 32×24 Resolution • Thermal Camera' : 'AMG8833 • 8×8 Resolution • Thermal Sensor'}
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <div className="flex items-center space-x-2 bg-slate-700/50 rounded-lg px-3 py-1.5 backdrop-blur-sm">
                <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse shadow-lg shadow-emerald-400/50"></span>
                <span className="text-sm font-semibold text-emerald-400">LIVE</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main visualization area */}
        <div className="relative p-6">
          <canvas
            ref={canvasRef}
            width={size}
            height={canvasHeight}
            className="w-full h-auto rounded-xl shadow-2xl border border-slate-600/50"
            style={{
              filter: 'contrast(140%) brightness(115%) saturate(130%)',
              imageRendering: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
            }}
          />

          {/* Enhanced temperature scale with smooth heatmap gradient */}
          <div className="absolute right-4 top-4 bottom-4 flex items-center space-x-3">
            <div className="relative h-full w-3 rounded-full overflow-hidden shadow-xl" style={{
              background: 'linear-gradient(to top, #003296 0%, #0064ff 20%, #00ffff 40%, #00ff64 60%, #96ff00 75%, #ffc800 85%, #ff0000 100%)',
              boxShadow: '0 0 20px rgba(255,255,255,0.1)'
            }}>
              {/* Scale markers for better temperature reference */}
              <div className="absolute top-0 left-0 right-0 h-px bg-white/40"></div>
              <div className="absolute top-1/6 left-0 right-0 h-px bg-white/20"></div>
              <div className="absolute top-2/6 left-0 right-0 h-px bg-white/20"></div>
              <div className="absolute top-1/2 left-0 right-0 h-px bg-white/25"></div>
              <div className="absolute top-4/6 left-0 right-0 h-px bg-white/20"></div>
              <div className="absolute top-5/6 left-0 right-0 h-px bg-white/20"></div>
              <div className="absolute bottom-0 left-0 right-0 h-px bg-white/40"></div>
            </div>

            <div className="flex flex-col justify-between h-full text-sm text-slate-200 font-semibold">
              <div className="text-right text-red-400">{colorbarMax ? `${colorbarMax}°C` : ''}</div>
              <div className="text-right text-cyan-400">{colorbarMin ? `${colorbarMin}°C` : ''}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThermalVisualization;