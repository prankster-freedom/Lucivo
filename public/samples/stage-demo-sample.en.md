---
title: "Stage Show Effects — Light Pointer & Circular Magnifier"
description: "Interactive Stage Show demo for experiencing Lucivo's Light Pointer (L) and WebGL Circular Magnifier (M)"
tags: ["Lucivo", "Stage", "Presentation", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Stage Show Effects Guide

Try the **Light Pointer (`L`)** and **Circular Magnifier (`M`)** right here using your keyboard or the bottom HUD.

> [!TIP]
> Press **`M`** to activate the WebGL Circular Magnifier, or **`L`** for the Light Pointer. Use `→` / `←` to step through scenes.

---

## 1. Zoom Into Dense Diagrams With the Magnifier

When presenting a detailed architecture diagram, press **`M`** to inspect nodes and labels clearly without losing surrounding context (press `1` / `2` / `3` to switch lens size).

```mermaid
flowchart LR
  subgraph Client["Frontend Layer"]
    UI["Web App<br/>SPA / PWA"]
    SDK["Realtime SDK"]
  end

  subgraph Edge["Edge & Gateway"]
    CDN["Edge CDN<br/>12ms Cache Hit"]
    GW["API Gateway<br/>JWT & Rate Limit"]
  end

  subgraph Core["Core Services"]
    AUTH["Auth Service<br/>OAuth 2.1 / Passkey"]
    ORDER["Order Orchestrator<br/>Saga Pattern"]
    SEARCH["Search Engine<br/>Vector + Full-Text"]
  end

  subgraph Data["Data Platform"]
    DB[("Distributed RDB<br/>Multi-AZ")]
    MQ[["Event Bus<br/>Kafka / PubSub"]]
    CACHE[("In-Memory Cache<br/>Redis Cluster")]
  end

  UI --> CDN --> GW
  SDK --> GW
  GW --> AUTH
  GW --> ORDER
  GW --> SEARCH
  AUTH --> CACHE
  ORDER --> DB
  ORDER --> MQ
  MQ --> SEARCH
  SEARCH --> CACHE
```

- **99.98%** — Annual Availability SLA (Multi-region active setup)
- **12 ms** — P95 Edge Cache Hit Latency
- **4.2x** — Peak Throughput Gain via Event-Driven Decoupling
- **0 sec** — Deployment Downtime with Blue/Green Rollouts

---

## 2. Guide Attention With the Light Pointer

Press **`L`** to turn on the luminous Light Pointer. Its soft glow and trail naturally guide your audience across comparison tables and key takeaways.

| Stage Tool | Shortcut | Best Used For | Extra Controls |
| :--- | :---: | :--- | :--- |
| **Light Pointer** | `L` | Highlighting table rows, metrics, and flow paths | Auto-switches off Magnifier |
| **Circular Magnifier** | `M` | Zooming into fine diagrams, code, and formulas | `1`/`2`/`3` for size; HUD for zoom |
| **Scene Overview** | `O` | Showing the full deck and jumping to any chapter | Click or use arrow keys |
| **Intermission / Q&A** | `B` / `Q` | Pausing smoothly for breaks or Q&A sessions | Press again to resume |
| **Auto-Advance Loop** | `A` | Unattended booth displays and signage | Adjust interval in HUD |

---

## 3. Keynote & Exhibition Flow

1. **Set the Frame**: Press `O` to preview the whole chapter structure before diving in.
2. **Inspect Details**: Toggle `M` on complex diagrams so back-row viewers can read every label.
3. **Close With Clarity**: Emphasize takeaways with `L`, then transition to Q&A with `Q`.

> Press **`Esc`** or click Exit in the bottom HUD to return to the editor and preview workspace.
