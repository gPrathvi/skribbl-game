import React, { useRef, useEffect, useState } from "react";

export default function Canvas({ socket, roomId, isDrawer }) {
  const canvasRef = useRef(null);
  const [brush, setBrush] = useState({ color: "#000000", size: 5 });
  const [strokes, setStrokes] = useState([]);
  const [drawing, setDrawing] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const currentStroke = useRef(null);
  const lastPoint = useRef(null);
  
  const colorPalette = [
    "#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#FFFF00", 
    "#FF00FF", "#00FFFF", "#FFA500", "#800080", "#FFC0CB", "#A52A2A",
    "#808080", "#90EE90", "#87CEEB", "#DDA0DD"
  ];

  // Socket listeners
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.imageSmoothingEnabled = true;

    // Draw stroke received from other players
    socket.on("draw", (stroke) => {
      drawStroke(ctx, stroke);
      setStrokes((s) => {
        const newStrokes = [...s, stroke];
        setCanUndo(newStrokes.length > 0);
        return newStrokes;
      });
    });

    // Update canvas for undo/clear
    socket.on("updateCanvas", (allStrokes) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      allStrokes.forEach((stroke) => drawStroke(ctx, stroke));
      setStrokes(allStrokes);
      setCanUndo(allStrokes.length > 0);
    });

    return () => {
      socket.off("draw");
      socket.off("updateCanvas");
    };
  }, [socket]);

  // Draw a single stroke on canvas with smooth curves
  const drawStroke = (ctx, stroke) => {
    if (stroke.path.length < 2) return;
    
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    
    ctx.beginPath();
    ctx.moveTo(stroke.path[0].x, stroke.path[0].y);
    
    // Use quadratic curves for smoother lines
    for (let i = 1; i < stroke.path.length - 1; i++) {
      const current = stroke.path[i];
      const next = stroke.path[i + 1];
      const midX = (current.x + next.x) / 2;
      const midY = (current.y + next.y) / 2;
      ctx.quadraticCurveTo(current.x, current.y, midX, midY);
    }
    
    // Draw the last point
    if (stroke.path.length > 1) {
      const lastPoint = stroke.path[stroke.path.length - 1];
      ctx.lineTo(lastPoint.x, lastPoint.y);
    }
    
    ctx.stroke();
  };

  // Get coordinates from mouse or touch event
  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    
    if (e.touches) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top
      };
    }
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  // Mouse and touch events
  const handleStart = (e) => {
    if (!isDrawer) return;
    // Allow drawing for everyone for testing - remove this line for production
    // if (!isDrawer) return;
    e.preventDefault();
    setDrawing(true);
    const coords = getCoordinates(e);
    const stroke = { color: brush.color, size: brush.size, path: [coords] };
    currentStroke.current = stroke;
    lastPoint.current = coords;
    
    // Immediately draw the starting point
    const ctx = canvasRef.current.getContext("2d");
    ctx.strokeStyle = brush.color;
    ctx.lineWidth = brush.size;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(coords.x, coords.y, brush.size / 2, 0, 2 * Math.PI);
    ctx.fill();
    
    setStrokes((s) => {
      const newStrokes = [...s, stroke];
      setCanUndo(newStrokes.length > 0);
      return newStrokes;
    });
  };

  const handleMove = (e) => {
    if (!isDrawer) return;
    if (!drawing) return;
    // Allow drawing for everyone for testing - remove this line for production
    // if (!isDrawer) return;
    e.preventDefault();
    const coords = getCoordinates(e);
    
    // Add smoothing by only adding points when there's enough distance
    const lastPt = lastPoint.current;
    const distance = Math.sqrt(Math.pow(coords.x - lastPt.x, 2) + Math.pow(coords.y - lastPt.y, 2));
    
    if (distance > 2) { // Minimum distance for smoother lines
      currentStroke.current.path.push(coords);
      lastPoint.current = coords;
      
      // Draw only the latest segment for better performance
      const ctx = canvasRef.current.getContext("2d");
      const path = currentStroke.current.path;
      if (path.length >= 2) {
        ctx.strokeStyle = brush.color;
        ctx.lineWidth = brush.size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        const prev = path[path.length - 2];
        const curr = path[path.length - 1];
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
    }
  };

  const handleEnd = (e) => {
    if (!isDrawer) return;
    // Allow drawing for everyone for testing - remove this line for production
    // if (!isDrawer) return;
    e.preventDefault();
    setDrawing(false);
    if (currentStroke.current && currentStroke.current.path.length > 0) {
      socket.emit("draw", { roomId, stroke: currentStroke.current });
    }
    currentStroke.current = null;
    lastPoint.current = null;
  };

  // Undo last stroke
  const undoStroke = () => socket.emit("undo", roomId);

  // Clear canvas
  const clearCanvas = () => socket.emit("clearCanvas", roomId);

  return (
    <div className="canvas-container">
      <canvas
        ref={canvasRef}
        width={800}
        height={600}
        onMouseDown={handleStart}
        onMouseMove={handleMove}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        onTouchStart={handleStart}
        onTouchMove={handleMove}
        onTouchEnd={handleEnd}
      />
      {/* Always show drawing controls */}
      <div className="canvas-controls">
          <div className="brush-section">
            <h4>🎨 Colors</h4>
            <div className="color-palette">
              {colorPalette.map((color) => (
                <button
                  key={color}
                  className={`color-swatch ${brush.color === color ? 'selected' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setBrush({ ...brush, color })}
                  title={`Select ${color}`}
                />
              ))}
            </div>
            
            <div className="custom-color">
              <label>Custom Color:</label>
              <input
                type="color"
                className="color-picker"
                value={brush.color}
                onChange={(e) => setBrush({ ...brush, color: e.target.value })}
                title="Custom color picker"
              />
            </div>
          </div>
          
          <div className="brush-section">
            <h4>✏️ Brush Size</h4>
            <div className="size-control">
              <div 
                className="size-indicator" 
                style={{ 
                  width: `${Math.max(brush.size, 8)}px`, 
                  height: `${Math.max(brush.size, 8)}px`,
                  backgroundColor: brush.color 
                }}
              />
              <input
                type="range"
                className="size-slider"
                min="1"
                max="30"
                value={brush.size}
                onChange={(e) => setBrush({ ...brush, size: parseInt(e.target.value) })}
                title="Brush size"
              />
              <span className="size-label">{brush.size}px</span>
            </div>
          </div>
          
          <div className="brush-section">
            <h4>🛠️ Actions</h4>
            <div className="canvas-actions">
              <button 
                className="action-btn undo-btn" 
                onClick={undoStroke}
                disabled={!canUndo}
                title="Undo last stroke"
              >
                ↶ Undo
              </button>
              <button 
                className="action-btn clear-btn" 
                onClick={clearCanvas}
                title="Clear canvas"
              >
                🗑️ Clear
              </button>
            </div>
          </div>
        </div>
      
      {!isDrawer && (
        <div className="non-drawer-status" style={{ textAlign: 'center', padding: '1rem', color: '#666', fontStyle: 'italic' }}>
          🎨 {strokes.length > 0 ? 'Watch and guess!' : 'Waiting for the artist to start drawing...'}
        </div>
      )}
    </div>
  );
}
