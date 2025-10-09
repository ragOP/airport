// src/components/DniDebugPanel.jsx
import React from "react";

export default function DniDebugPanel({ logs }) {
  return (
    <div
      style={{
        position: "fixed",
        bottom: 12,
        right: 12,
        width: 360,
        maxHeight: 300,
        overflow: "auto",
        background: "rgba(0,0,0,0.85)",
        color: "#eee",
        fontSize: 12,
        padding: 10,
        borderRadius: 8,
        zIndex: 99999,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6 }}>DNI Debug</div>
      {(logs && logs.length ? logs : ["(no logs)"]).map((l, i) => (
        <div key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 4 }}>
          {typeof l === "string" ? l : JSON.stringify(l)}
        </div>
      ))}
    </div>
  );
}
