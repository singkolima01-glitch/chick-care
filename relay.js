import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import os from 'os';

const DEFAULT_PORT = 8083;
const HTTP_PORT = 8084;

// Track clients
const clients = {
  sensors: new Set(),
  controllers: new Set(),
  frontend: new Set()
};

let lastNormalizedAMG = null;
let lastBrightness = null;

function main() {
  const wss = new WebSocketServer({ port: DEFAULT_PORT, host: '0.0.0.0' });

  // Simple HTTP fallback server (for devices that can't keep WS)
  const httpServer = createServer((req, res) => {
    if (req.method === 'POST' && (req.url === '/broadcast' || req.url === '/brightness')) {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          console.log(`📥 [HTTP] Received ${req.url} payload: ${body}`);
          // Broadcast same as WS messages
          if (parsed && (parsed.type === 'dimmer' || parsed.type === 'brightness')) {
            // reuse forwarding logic below by stringifying parsed
            const messageToSend = JSON.stringify(parsed);
            let sentCount = 0;
            [...clients.sensors, ...clients.controllers, ...clients.frontend].forEach(client => {
              if (client.readyState === 1) {
                try { client.send(messageToSend); sentCount++; } catch (e) {}
              }
            });
            console.log(`   📤 HTTP forwarded to ${sentCount} clients`);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, forwarded: sentCount }));
            return;
          }
        } catch (e) {
          console.log('   ❌ HTTP parse error', e.message);
        }
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false }));
      });
      return;
    }
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
    console.log(`🌐 [HTTP Relay] Server listening on http://0.0.0.0:${HTTP_PORT}`);
  });

  console.log(`🎯 [WS Relay] Server starting on ws://0.0.0.0:${DEFAULT_PORT}`);
  console.log(`📡 [WS Relay] Your PC IP addresses that ESP32 can connect to:`);
  
  // Show available IPs
  const nets = os.networkInterfaces();
  
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`   → ws://${net.address}:${DEFAULT_PORT}`);
      }
    }
  }

  wss.on('connection', function connection(ws, req) {
    const id = Math.random().toString(36).slice(2, 9);
    const remoteAddr = req.socket.remoteAddress;
    const remotePort = req.socket.remotePort;
    
    console.log(`\n🔌 [WS] NEW CONNECTION from ${remoteAddr}:${remotePort} (ID: ${id})`);

    let clientType = 'frontend'; // Default to frontend
    ws._id = id;
    ws._remoteAddr = remoteAddr;

    // Send immediate welcome
    try {
      ws.send(JSON.stringify({
        type: 'relay_hello',
        message: 'Connected to relay server',
        yourId: id,
        timestamp: Date.now()
      }));
    } catch (e) {}

    // Add to frontend by default
    clients.frontend.add(ws);

    ws.on('message', function message(data) {
      let dataStr = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
      console.log(`📨 [WS ${id}] Received ${dataStr.length} bytes`);
      
      if (dataStr.length > 200) {
        console.log(`   Preview: ${dataStr.substring(0, 200)}...`);
      } else {
        console.log(`   Data: ${dataStr}`);
      }

      let parsed = null;
      try {
        parsed = JSON.parse(dataStr);
      } catch (e) {
        console.log(`   ❌ Not valid JSON`);
        return;
      }

      // CLASSIFY CLIENT (only change if it's actually a sensor or controller)
      if (clientType === 'frontend') {
        if (parsed.amg || parsed.sensorType === 'AMG8833' || parsed.sensorType === 'MLX90640') {
          clients.frontend.delete(ws);
          clientType = 'sensor';
          clients.sensors.add(ws);
          console.log(`   ✅ Reclassified as ${parsed.sensorType} SENSOR`);
        } else if (parsed.type === 'sensor_connected') {
          clients.frontend.delete(ws);
          clientType = 'sensor';
          clients.sensors.add(ws);
          console.log(`   ✅ Reclassified as SENSOR (handshake)`);
        } else if (parsed.type === 'controller') {
          clients.frontend.delete(ws);
          clientType = 'controller';
          clients.controllers.add(ws);
          console.log(`   ✅ Reclassified as ESP32 CONTROLLER`);
        }
        
        console.log(`   👥 Current: ${clients.sensors.size} sensors, ${clients.controllers.size} controllers, ${clients.frontend.size} frontends`);
      }

      // Allow reclassification from controller to sensor for MLX90640 data
      if (clientType === 'controller' && parsed.sensorType === 'MLX90640') {
        clients.controllers.delete(ws);
        clientType = 'sensor';
        clients.sensors.add(ws);
        console.log(`   🔄 Reclassified CONTROLLER → MLX90640 SENSOR`);
        console.log(`   👥 Current: ${clients.sensors.size} sensors, ${clients.controllers.size} controllers, ${clients.frontend.size} frontends`);
      }

      // FORWARD DIMMER COMMANDS AND BRIGHTNESS FEEDBACK TO ALL CLIENTS (MULTI-ZONE SUPPORT)
      if (parsed.type === 'dimmer' || parsed.type === 'brightness') {
        const zone = parsed.zone || 'zone1'; // Default to zone1 if not specified
        if (parsed.type === 'dimmer') {
          console.log(`   💡 Dimmer command received: zone=${zone}, value=${parsed.value}`);
        } else {
          console.log(`   📊 Brightness feedback received: zone=${zone}, value=${parsed.value}`);
          lastBrightness = parsed.value;
        }
        const messageToSend = JSON.stringify(parsed);
        
        let sentCount = 0;
        // Forward to ALL clients (including sender for feedback)
        [...clients.sensors, ...clients.controllers, ...clients.frontend].forEach(client => {
          if (client.readyState === 1) {
            try {
              client.send(messageToSend);
              sentCount++;
            } catch (e) {}
          }
        });
        
        console.log(`   📤 Forwarded to ${sentCount} clients`);
      }

      // PROCESS AMG8833 DATA
      if (clientType === 'sensor' && parsed.amg && parsed.amg.d) {
        console.log(`   🔥 Processing AMG8833 data: ${parsed.amg.d.length} pixels`);
        
        if (parsed.amg.d.length === 64) {
          // Convert to grid
          const grid = [];
          for (let r = 0; r < 8; r++) {
            const row = [];
            for (let c = 0; c < 8; c++) {
              row.push(Number(parsed.amg.d[r * 8 + c]) || 25.0);
            }
            grid.push(row);
          }

          const normalizedAMG = {
            sensorType: 'AMG8833',
            grid: grid,
            minTemp: parsed.amg.min || 25,
            maxTemp: parsed.amg.max || 25,
            averageTemp: parsed.amg.avg || 25,
            environmentTemp: parsed.amg.env || 25,
            timestamp: Date.now()
          };

          lastNormalizedAMG = normalizedAMG;
          const messageToSend = JSON.stringify(normalizedAMG);
          
          console.log(`   📤 Sending to ${clients.frontend.size} frontends`);
          
          // Send to all frontends
          let sentCount = 0;
          clients.frontend.forEach(client => {
            try {
              if (client.readyState === 1) {
                client.send(messageToSend);
                sentCount++;
              }
            } catch (e) {}
          });
          
          console.log(`   ✅ Successfully sent to ${sentCount} frontends`);
        }
      }

      // PROCESS MLX90640 DATA
      if (clientType === 'sensor' && parsed.sensorType === 'MLX90640') {
        console.log(`   🔥 Processing MLX90640 data: ${parsed.pixels ? parsed.pixels.length : 0} pixels`);
        
        // Forward as-is to frontends
        const messageToSend = JSON.stringify(parsed);
        
        console.log(`   📤 Sending to all clients except sender`);
        
        let sentCount = 0;
        [...clients.sensors, ...clients.controllers, ...clients.frontend].forEach(client => {
          try {
            if (client.readyState === 1) {
              client.send(messageToSend);
              sentCount++;
            }
          } catch (e) {}
        });
        
        console.log(`   ✅ Successfully sent to ${sentCount} frontends`);
      }
    });

    ws.on('close', () => {
      clients.sensors.delete(ws);
      clients.controllers.delete(ws);
      clients.frontend.delete(ws);
      console.log(`   🔌 [WS ${id}] DISCONNECTED (was: ${clientType})`);
      console.log(`   👥 Remaining: ${clients.sensors.size} sensors, ${clients.controllers.size} controllers, ${clients.frontend.size} frontends`);
    });

    ws.on('error', (err) => {
      console.log(`   ❌ [WS ${id}] ERROR: ${err.message}`);
    });
  });

  // Periodic status
  setInterval(() => {
    console.log(`📊 [STATUS] Sensors: ${clients.sensors.size}, Controllers: ${clients.controllers.size}, Frontends: ${clients.frontend.size}`);
  }, 30000);
}

// Start the server
try {
  main();
  console.log('✅ Relay server started successfully');
} catch (err) {
  console.error('❌ Failed to start relay server:', err.message);
  process.exit(1);
}