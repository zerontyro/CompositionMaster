# Composition Master 📸

Composition Master is a photography training toolkit featuring **Real-time Live Composition Assistance** powered by on-device computer vision and live AI coaching. It helps photographers structure their shots using mathematical principles.

This repository packages two distinct implementations:
1. **`android_app/`**: A native Android mobile app built with Kotlin, Jetpack Compose, and CameraX.
2. **`web_prototype/`**: An interactive web-based demonstration running pixel-level computer vision in pure vanilla JavaScript.

---

## Technical Features & Modes

*   **📐 Geometric & Lines**: Edge map analysis using Sobel operators, projecting perspective diagonal paths to guide vanishing lines.
*   **🌗 Light & Shadow (Chiaroscuro)**: Scans blocks for standard-deviation luminance transitions to highlight dramatic chiaroscuro contrast boundaries.
*   **🎬 Cinematic Frame**: Crops the preview to 21:9 anamorphic aspect ratios, displays safe margins, and plots "Looking Room" indicators in the direction of the subject's gaze.
*   **⬜ Minimalist Space**: Scans grid quadrants for pixel edge density (frequency clutter), outlining clutter warnings and verifying positive/negative space ratios.
*   **♯ Rule of Thirds**: Overlays golden ratios, locks interactive click-to-focus subject targets, and triggers vibration pulses + synthesized audio haptic ticks when subjects align with intersections.
*   **🧠 AI Coach (Voice/Text)**: Contextually analyzes live metrics (symmetry coefficients, lines counts, space ratios) to display text suggestions and speak layout adjustments using native device speech synthesis (TTS).

---

## Directory Index

*   [`web_prototype/`](./web_prototype): Standalone single-page web app.
    *   `index.html`: Structuring layers.
    *   `style.css`: Sleek glassmorphic dark theme.
    *   `app.js`: Low-latency pixel processing canvas loop.
*   [`android_app/`](./android_app): Gradle-managed Kotlin Android project.
    *   `MainActivity.kt`: Bound lifecycle preview and Compose ui layout widgets.
    *   `CompositionAnalyzer.kt`: CameraX analyzer frame processing loop in Kotlin.
    *   `AndroidManifest.xml`: Standard camera permission declarations.

---

## Getting Started

### 1. Web Prototype
To test the web-based canvas analysis loop in a browser:
1.  Navigate to the web folder and host a static HTTP server:
    ```bash
    cd web_prototype
    python -m http.server 8000
    ```
2.  Open **[http://localhost:8000](http://localhost:8000)**.
3.  If camera permissions are blocked or unavailable, the prototype automatically falls back to curated preset landscape/interior photos.

### 2. Android Mobile App
To compile the Android app from the CLI:
1.  Navigate to the android folder:
    ```bash
    cd android_app
    ```
2.  Ensure your environment has the Android SDK (`ANDROID_HOME`) and a JDK 17+ configured.
3.  Run the Gradle compile wrapper:
    ```bash
    ./gradlew assembleDebug
    ```
    This generates the debug APK in `app/build/outputs/apk/debug/app-debug.apk`.
