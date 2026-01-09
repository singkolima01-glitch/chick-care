import { useState } from 'react';
import { useWebSocket } from '../context/WebSocketContext';
import toast from 'react-hot-toast';
import { Lightbulb, Power } from 'lucide-react';

const ESP32_HOST = 'http://192.168.X.X'; // Replace with your ESP32's actual IP

const LightingPage = () => {
  const [targetBrightnessZone1, setTargetBrightnessZone1] = useState(70);
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const { isConnected, sendRequest, currentBrightnessZone1 } = useWebSocket();

  // Use actual brightness from context, fallback to target if not available
  const brightnessZone1 = currentBrightnessZone1 !== null ? currentBrightnessZone1 : targetBrightnessZone1;

  // Send dimmer command via WebSocket
  const sendDimmerCommand = async (zone: string, value: number) => {
    try {
      setIsLoading(true);
      const cmd = {
        type: 'dimmer',
        zone: zone,
        value: Math.round(Math.max(0, Math.min(100, value)))
      };
      const sent = sendRequest(cmd);
      if (sent) {
        setTargetBrightnessZone1(value);
        setLastUpdated(new Date());
        return true;
      }

      // Fallback: call ESP32 HTTP API directly
      const url = `${ESP32_HOST}/set?b=${Math.round(cmd.value)}`;
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) {
        toast.error(`Device HTTP error: ${resp.status}`);
        return false;
      }
      setTargetBrightnessZone1(value);
      setLastUpdated(new Date());
      return true;
    } catch (err) {
      console.error('Error sending dimmer command:', err);
      toast.error('Failed to send brightness command');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Handle slider change for Zone 1
  const handleSliderChangeZone1 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value, 10);
    setTargetBrightnessZone1(value);
  };

  // Send brightness when slider is released for Zone 1
  const handleSliderReleaseZone1 = async () => {
    if (targetBrightnessZone1 !== brightnessZone1) {
      await sendDimmerCommand('zone1', targetBrightnessZone1);
      toast.success(`Zone 1 brightness set to ${targetBrightnessZone1}%`);
    }
  };

  // Quick presets
  const applyPresetZone1 = async (value: number) => {
    setTargetBrightnessZone1(value);
    await sendDimmerCommand('zone1', value);
  };
  
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Lighting Controls</h1>
        <p className="text-slate-400 mt-1">
          Multi-zone AC light dimmer control
        </p>
      </div>

      {/* Connection Status */}
      <div className={`p-4 rounded-lg border ${isConnected ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-full animate-pulse ${isConnected ? 'bg-emerald-400' : 'bg-red-400'}`}></div>
            <span className={`text-sm font-medium ${isConnected ? 'text-emerald-300' : 'text-red-300'}`}>
              {isConnected ? 'Connected to Relay' : 'Disconnected'}
            </span>
          </div>
          {lastUpdated && (
            <span className="text-xs text-slate-400">
              Last update: {lastUpdated.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Zone 1 Control Card */}
      <div className="group relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-slate-700/50 shadow-2xl">
        <div className="absolute inset-0 bg-gradient-to-br from-yellow-500/5 via-transparent to-orange-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
        
        <div className="relative p-8 space-y-8">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-yellow-500/20 rounded-lg">
                <Lightbulb size={28} className="text-yellow-400" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">Zone 1</h2>
                <p className="text-sm text-slate-400">AC dimmer brightness control</p>
              </div>
            </div>
            <button
              onClick={() => applyPresetZone1(brightnessZone1 > 0 ? 0 : 100)}
              disabled={!isConnected || isLoading}
              className={`p-3 rounded-lg transition-colors ${
                brightnessZone1 > 0 ? 'bg-yellow-500/20 hover:bg-yellow-500/30' : 'bg-slate-700/50 hover:bg-slate-600/50'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <Power size={24} className={brightnessZone1 > 0 ? 'text-yellow-400' : 'text-slate-400'} />
            </button>
          </div>

          {/* Brightness Display */}
          <div className="text-center space-y-2">
            <div className="text-6xl font-bold bg-gradient-to-r from-yellow-400 to-orange-400 bg-clip-text text-transparent">
              {brightnessZone1}%
            </div>
            <p className="text-slate-400">Current brightness</p>
          </div>

          {/* Slider */}
          <div className="space-y-4">
            <input
              type="range"
              min="0"
              max="100"
              value={targetBrightnessZone1}
              onChange={handleSliderChangeZone1}
              onMouseUp={handleSliderReleaseZone1}
              onTouchEnd={handleSliderReleaseZone1}
              disabled={!isConnected || isLoading}
              className="w-full h-3 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-yellow-500 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: `linear-gradient(to right, rgb(15,23,42) 0%, rgb(250,204,21) ${targetBrightnessZone1}%, rgb(51,65,85) ${targetBrightnessZone1}%, rgb(51,65,85) 100%)`
              }}
            />
            <div className="flex justify-between text-xs text-slate-400">
              <span>Off</span>
              <span>50%</span>
              <span>Full</span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="grid grid-cols-4 gap-3">
            <button
              onClick={() => applyPresetZone1(0)}
              disabled={!isConnected || isLoading}
              className="p-4 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors border border-slate-600/30 hover:border-slate-500/50"
            >
              <div className="text-2xl mb-1">💤</div>
              <div className="text-xs text-slate-300">Off</div>
            </button>
            <button
              onClick={() => applyPresetZone1(25)}
              disabled={!isConnected || isLoading}
              className="p-4 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors border border-slate-600/30 hover:border-slate-500/50"
            >
              <div className="text-2xl mb-1">🌙</div>
              <div className="text-xs text-slate-300">Low</div>
            </button>
            <button
              onClick={() => applyPresetZone1(50)}
              disabled={!isConnected || isLoading}
              className="p-4 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors border border-slate-600/30 hover:border-slate-500/50"
            >
              <div className="text-2xl mb-1">☀️</div>
              <div className="text-xs text-slate-300">Mid</div>
            </button>
            <button
              onClick={() => applyPresetZone1(100)}
              disabled={!isConnected || isLoading}
              className="p-4 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors border border-slate-600/30 hover:border-slate-500/50"
            >
              <div className="text-2xl mb-1">🔆</div>
              <div className="text-xs text-slate-300">Full</div>
            </button>
          </div>

          {/* Status Info */}
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-700/30">
            <div className="text-center p-3 bg-slate-800/50 rounded-lg">
              <p className="text-xs text-slate-400 mb-1">Status</p>
              <p className="text-sm font-semibold text-white">{brightnessZone1 > 0 ? 'On' : 'Off'}</p>
            </div>
            <div className="text-center p-3 bg-slate-800/50 rounded-lg">
              <p className="text-xs text-slate-400 mb-1">Brightness</p>
              <p className="text-sm font-semibold text-yellow-400">{brightnessZone1}%</p>
            </div>
            <div className="text-center p-3 bg-slate-800/50 rounded-lg">
              <p className="text-xs text-slate-400 mb-1">Connection</p>
              <p className="text-sm font-semibold text-emerald-400">{isConnected ? 'Active' : 'Idle'}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Zone 2 removed - single-zone layout now */}
    </div>
  );
};

export default LightingPage;