package com.example.compositionmaster.ui.main

import android.Manifest
import android.content.Context
import android.graphics.Bitmap
import android.content.pm.PackageManager
import android.speech.tts.TextToSpeech
import android.view.HapticFeedbackConstants
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.example.compositionmaster.CompositionAnalyzer
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.abs

@Composable
fun MainScreen(
  onItemClick: (androidx.navigation3.runtime.NavKey) -> Unit,
  modifier: Modifier = Modifier,
  viewModel: MainScreenViewModel = androidx.lifecycle.viewmodel.compose.viewModel { MainScreenViewModel(com.example.compositionmaster.data.DefaultDataRepository()) }
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val view = LocalView.current

  // State Variables
  var cameraPermissionGranted by remember {
    mutableStateOf(
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    )
  }

  val permissionLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.RequestPermission(),
    onResult = { isGranted ->
      cameraPermissionGranted = isGranted
    }
  )

  // Request permission on start
  LaunchedEffect(Unit) {
    if (!cameraPermissionGranted) {
      permissionLauncher.launch(Manifest.permission.CAMERA)
    }
  }

  if (cameraPermissionGranted) {
    CameraCompositionLayout(context, lifecycleOwner, view)
  } else {
    PermissionDeniedScreen {
      permissionLauncher.launch(Manifest.permission.CAMERA)
    }
  }
}

@Composable
fun CameraCompositionLayout(context: Context, lifecycleOwner: androidx.lifecycle.LifecycleOwner, view: android.view.View) {
  // Mode selection state: geometric, light-shadow, cinematic, minimalist, thirds
  var currentMode by remember { mutableStateOf("geometric") }
  var gridVisible by remember { mutableStateOf(true) }
  var soundEnabled by remember { mutableStateOf(true) }
  
  // Real-time analysis callback state
  var analysisResult by remember { mutableStateOf<CompositionAnalyzer.Result?>(null) }
  var subjectLocked by remember { mutableStateOf(true) }
  var subjectPos by remember { mutableStateOf(Offset(0.35f, 0.35f)) } // normalized

  // Gemini API Key variables
  val scope = rememberCoroutineScope()
  var geminiApiKey by remember { mutableStateOf("") }
  var showApiKeyDialog by remember { mutableStateOf(false) }
  var aiCritiqueText by remember { mutableStateOf<String?>(null) }

  // Load API key on startup
  LaunchedEffect(Unit) {
    val prefs = context.getSharedPreferences("composition_master_prefs", Context.MODE_PRIVATE)
    geminiApiKey = prefs.getString("gemini_api_key", "") ?: ""
  }

  // Helper to save API key
  fun saveApiKey(key: String) {
    geminiApiKey = key
    val prefs = context.getSharedPreferences("composition_master_prefs", Context.MODE_PRIVATE)
    prefs.edit().putString("gemini_api_key", key).apply()
  }

  // Text-To-Speech setup
  var tts: TextToSpeech? by remember { mutableStateOf(null) }
  var lastSpokenText by remember { mutableStateOf("") }

  DisposableEffect(context) {
    val engine = TextToSpeech(context) { status ->
      if (status == TextToSpeech.SUCCESS) {
        tts?.language = Locale.US
      }
    }
    tts = engine
    onDispose {
      engine.stop()
      engine.shutdown()
    }
  }

  // Trigger voice feedback when advice changes
  fun speakAdvice(advice: String) {
    if (soundEnabled && advice != lastSpokenText) {
      lastSpokenText = advice
      tts?.speak(advice, TextToSpeech.QUEUE_FLUSH, null, null)
    }
  }

  // AI Coach advice logic
  val coachAdvice = remember(currentMode, analysisResult, subjectPos) {
    val result = analysisResult
    if (result == null) {
      "Initializing composition engine... Scan scene for depth."
    } else {
      when (currentMode) {
        "geometric" -> {
          if (result.leadingLinesCount <= 1) {
            "No strong leading lines. Align walls or linear structures."
          } else {
            "Leading lines detected! Shift camera to point diagonals to your subject."
          }
        }
        "light-shadow" -> {
          if (result.symmetryScore > 80) {
            "Dramatic shadow edges found. Expose for highlights to build contrast."
          } else {
            "High contrast zones identified. Position shadows bordering the frame."
          }
        }
        "cinematic" -> {
          if (result.symmetryScore > 90) {
            "Cinematic symmetry active. Center subject and maintain breathing room."
          } else {
            val dir = if (subjectPos.x < 0.5f) "right" else "left"
            "Cinematic mode: Subject offset. Leave more looking room on the $dir."
          }
        }
        "minimalist" -> {
          if (result.negativeSpacePercent < 55) {
            "Too crowded. Step back or tilt upwards to expand negative space."
          } else {
            "Superb minimalist layout (${result.negativeSpacePercent}% empty). Keep subject isolated."
          }
        }
        "thirds" -> {
          val intersections = listOf(
            Offset(1/3f, 1/3f), Offset(2/3f, 1/3f),
            Offset(1/3f, 2/3f), Offset(2/3f, 2/3f)
          )
          var minDist = 999f
          var nearestIdx = 0
          intersections.forEachIndexed { idx, pt ->
            val d = Math.hypot((subjectPos.x - pt.x).toDouble(), (subjectPos.y - pt.y).toDouble()).toFloat()
            if (d < minDist) {
              minDist = d
              nearestIdx = idx
            }
          }

          if (minDist < 0.08f) {
            "Rule of Thirds locked! Hold steady and snap."
          } else {
            val names = listOf("top-left", "top-right", "bottom-left", "bottom-right")
            "Slide target closer to the ${names[nearestIdx]} intersection."
          }
        }
        else -> "Arrange frame according to guidelines."
      }
    }
  }

  val coachTextDisplay = aiCritiqueText ?: coachAdvice

  // Speak coach suggestions when appropriate
  LaunchedEffect(coachTextDisplay, soundEnabled) {
    if (soundEnabled) {
      speakAdvice(coachTextDisplay)
    } else {
      tts?.stop()
    }
  }

  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color(0xFF070709))
  ) {
    // 1. Camera preview & Live overlays
    val previewView = remember { PreviewView(context) }
    val cameraExecutor = remember { Executors.newSingleThreadExecutor() }

    LaunchedEffect(previewView) {
      val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
      cameraProviderFuture.addListener({
        val cameraProvider = cameraProviderFuture.get()
        val preview = Preview.Builder().build().also {
          it.setSurfaceProvider(previewView.surfaceProvider)
        }

        val imageAnalysis = ImageAnalysis.Builder()
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()
          .also {
            it.setAnalyzer(cameraExecutor, CompositionAnalyzer { result ->
              analysisResult = result
              // Perform physical haptic feedback trigger when horizon aligns
              if (result.isHorizonAligned && result.symmetryScore > 90) {
                view.post { view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) }
              }
            })
          }

        try {
          cameraProvider.unbindAll()
          cameraProvider.bindToLifecycle(
            lifecycleOwner,
            CameraSelector.DEFAULT_BACK_CAMERA,
            preview,
            imageAnalysis
          )
        } catch (e: Exception) {
          e.printStackTrace()
        }
      }, ContextCompat.getMainExecutor(context))
    }

    // Camera Feed Frame
    AndroidView(
      factory = { previewView },
      modifier = Modifier
        .fillMaxSize()
        .pointerInput(Unit) {
          detectTapGestures { offset ->
            val tapX = offset.x / previewView.width
            val tapY = offset.y / previewView.height
            subjectPos = Offset(tapX, tapY)
            subjectLocked = true
            view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
          }
        }
    )

    // 2. Real-time Canvas Vector Overlays
    Canvas(modifier = Modifier.fillMaxSize()) {
      val canvasW = size.width
      val canvasH = size.height

      // A. Cinematic cropping (black bars)
      if (currentMode == "cinematic") {
        val barHeight = canvasH * 0.12f
        drawRect(Color.Black, size = Size(canvasW, barHeight))
        drawRect(Color.Black, topLeft = Offset(0f, canvasH - barHeight), size = Size(canvasW, barHeight))
      }

      // Render grid lines
      if (gridVisible) {
        val stroke = 1.dp.toPx()
        val color = Color.White.copy(alpha = 0.2f)

        // Third lines
        drawLine(color, Offset(canvasW / 3, 0f), Offset(canvasW / 3, canvasH), strokeWidth = stroke)
        drawLine(color, Offset(2 * canvasW / 3, 0f), Offset(2 * canvasW / 3, canvasH), strokeWidth = stroke)
        drawLine(color, Offset(0f, canvasH / 3), Offset(canvasW, canvasH / 3), strokeWidth = stroke)
        drawLine(color, Offset(0f, 2 * canvasH / 3), Offset(canvasW, 2 * canvasH / 3), strokeWidth = stroke)

        // Gyroscopic Spirit Level Indicator in Center
        val centerX = canvasW / 2
        val centerY = canvasH / 2
        val tiltX = (analysisResult?.horizonTilt ?: 0f) * 15f
        val isAligned = analysisResult?.isHorizonAligned ?: true
        val levelColor = if (isAligned) Color(0xFF00E676) else Color(0xFFFFB300)

        // Target center ring
        drawCircle(levelColor.copy(alpha = 0.7f), radius = 15.dp.toPx(), center = Offset(centerX, centerY), style = Stroke(2.dp.toPx()))
        // Floating Bubble
        drawCircle(levelColor.copy(alpha = 0.6f), radius = 6.dp.toPx(), center = Offset(centerX + tiltX, centerY))
        
        // Alignment horizontal bars
        drawLine(levelColor.copy(alpha = 0.7f), Offset(centerX - 40.dp.toPx(), centerY), Offset(centerX - 20.dp.toPx(), centerY), strokeWidth = 2.dp.toPx())
        drawLine(levelColor.copy(alpha = 0.7f), Offset(centerX + 20.dp.toPx(), centerY), Offset(centerX + 40.dp.toPx(), centerY), strokeWidth = 2.dp.toPx())
      }

      // Mode-specific overlays
      val result = analysisResult
      if (result != null) {
        when (currentMode) {
          "geometric" -> {
            result.lineSegments.forEach { line ->
              val strokeColor = Color(0xFF00F2FE)
              drawLine(
                color = strokeColor,
                start = Offset(line.x1 * canvasW, line.y1 * canvasH),
                end = Offset(line.x2 * canvasW, line.y2 * canvasH),
                strokeWidth = 3.dp.toPx()
              )
            }
          }
          "minimalist" -> {
            // Draw cluttered quadrants in translucent warning red
            val quadW = canvasW / 2
            val quadH = canvasH / 2
            val warningColor = Color(0xFFFF3D00).copy(alpha = 0.12f)
            
            result.cleanQuadrants.forEachIndexed { idx, clean ->
              if (!clean) {
                val qx = (idx % 2) * quadW
                val qy = (idx / 2) * quadH
                drawRect(warningColor, topLeft = Offset(qx, qy), size = Size(quadW, quadH))
                drawRect(Color(0xFFFF3D00).copy(alpha = 0.4f), topLeft = Offset(qx + 8.dp.toPx(), qy + 8.dp.toPx()), size = Size(quadW - 16.dp.toPx(), quadH - 16.dp.toPx()), style = Stroke(1.5.dp.toPx()))
              }
            }
          }
          "thirds" -> {
            val ints = listOf(
              Offset(canvasW / 3, canvasH / 3), Offset(2 * canvasW / 3, canvasH / 3),
              Offset(canvasW / 3, 2 * canvasH / 3), Offset(2 * canvasW / 3, 2 * canvasH / 3)
            )
            ints.forEach { pt ->
              val d = Math.hypot((subjectPos.x * canvasW - pt.x).toDouble(), (subjectPos.y * canvasH - pt.y).toDouble()).toFloat()
              val isMatch = d < (canvasW * 0.08f)
              if (isMatch) {
                drawCircle(Color(0xFF00E676), radius = 20.dp.toPx(), center = pt, style = Stroke(3.dp.toPx()))
                drawCircle(Color(0xFF00E676), radius = 4.dp.toPx(), center = pt)
              } else {
                drawCircle(Color.White.copy(alpha = 0.3f), radius = 8.dp.toPx(), center = pt, style = Stroke(1.dp.toPx()))
              }
            }
          }
          "cinematic" -> {
            if (subjectLocked) {
              val barHt = canvasH * 0.12f
              val renderingY = barHt + subjectPos.y * (canvasH - 2f * barHt)
              val sjX = subjectPos.x * canvasW
              
              val arrowLength = 50.dp.toPx()
              val arrowDir = if (sjX < canvasW / 2f) 1f else -1f
              
              // Draw look vector arrow
              drawLine(Color(0xFF00E676), Offset(sjX, renderingY), Offset(sjX + arrowDir * arrowLength, renderingY), strokeWidth = 2.dp.toPx())
              drawCircle(Color(0xFF00E676), radius = 6.dp.toPx(), center = Offset(sjX, renderingY))
            }
          }
        }
      }

      // Draw locked subject bracket
      if (subjectLocked) {
        val barHt = if (currentMode == "cinematic") canvasH * 0.12f else 0f
        val renderingY = barHt + subjectPos.y * (canvasH - 2f * barHt)
        val sx = subjectPos.x * canvasW
        val sy = renderingY
        
        val bracketSize = 14.dp.toPx()
        val stroke = 2.dp.toPx()
        val c = Color(0xFF00F2FE)

        // Top Left Bracket
        drawLine(c, Offset(sx - bracketSize, sy - bracketSize), Offset(sx - bracketSize + 4.dp.toPx(), sy - bracketSize), strokeWidth = stroke)
        drawLine(c, Offset(sx - bracketSize, sy - bracketSize), Offset(sx - bracketSize, sy - bracketSize + 4.dp.toPx()), strokeWidth = stroke)
        // Top Right Bracket
        drawLine(c, Offset(sx + bracketSize, sy - bracketSize), Offset(sx + bracketSize - 4.dp.toPx(), sy - bracketSize), strokeWidth = stroke)
        drawLine(c, Offset(sx + bracketSize, sy - bracketSize), Offset(sx + bracketSize, sy - bracketSize + 4.dp.toPx()), strokeWidth = stroke)
        // Bottom Left Bracket
        drawLine(c, Offset(sx - bracketSize, sy + bracketSize), Offset(sx - bracketSize + 4.dp.toPx(), sy + bracketSize), strokeWidth = stroke)
        drawLine(c, Offset(sx - bracketSize, sy + bracketSize), Offset(sx - bracketSize, sy + bracketSize - 4.dp.toPx()), strokeWidth = stroke)
        // Bottom Right Bracket
        drawLine(c, Offset(sx + bracketSize, sy + bracketSize), Offset(sx + bracketSize - 4.dp.toPx(), sy + bracketSize), strokeWidth = stroke)
        drawLine(c, Offset(sx + bracketSize, sy + bracketSize), Offset(sx + bracketSize, sy + bracketSize - 4.dp.toPx()), strokeWidth = stroke)

        // Central dot
        drawCircle(c, radius = 3.dp.toPx(), center = Offset(sx, sy))
      }
    }

    // 3. Floating Glassmorphic Top Controls
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .safeDrawingPadding()
        .padding(horizontal = 20.dp, vertical = 10.dp),
      horizontalArrangement = Arrangement.End,
      verticalAlignment = Alignment.CenterVertically
    ) {
      GlassIconButton(
        text = if (gridVisible) "🌐" else "⚫",
        onClick = {
          gridVisible = !gridVisible
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
      )
      Spacer(modifier = Modifier.width(10.dp))
      GlassIconButton(
        text = if (soundEnabled) "🔊" else "🔇",
        onClick = {
          soundEnabled = !soundEnabled
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
      )
      Spacer(modifier = Modifier.width(10.dp))
      GlassIconButton(
        text = "⚙️",
        onClick = {
          showApiKeyDialog = true
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
      )
      Spacer(modifier = Modifier.width(10.dp))
      GlassIconButton(
        text = "🤖",
        onClick = {
          if (geminiApiKey.isEmpty()) {
            showApiKeyDialog = true
          } else {
            val bitmap = previewView.bitmap
            if (bitmap != null) {
              view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
              scope.launch {
                aiCritiqueText = "Analyzing frame with Gemini..."
                aiCritiqueText = invokeGeminiCritique(bitmap, geminiApiKey)
              }
            } else {
              aiCritiqueText = "Camera feed not ready."
            }
          }
        }
      )
    }

    // 4. Floating Coach Instruction Banner (Bottom Third)
    Column(
      modifier = Modifier
        .align(Alignment.BottomCenter)
        .padding(bottom = 120.dp)
        .padding(horizontal = 24.dp)
    ) {
      Box(
        modifier = Modifier
          .fillMaxWidth()
          .clip(RoundedCornerShape(16.dp))
          .background(Color(0xD9121218))
          .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(16.dp))
          .padding(16.dp)
      ) {
        Column {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text(
              text = if (aiCritiqueText != null) "GEMINI CRITIQUE" else "AI COACH",
              color = if (aiCritiqueText != null) Color(0xFFFFB300) else Color(0xFF00F2FE),
              fontSize = 11.sp,
              fontWeight = FontWeight.Bold,
              fontFamily = FontFamily.Monospace,
              letterSpacing = 1.sp
            )
            Text(
              text = if (aiCritiqueText != null) "CLOUD" else "LIVE",
              color = Color.White.copy(alpha = 0.4f),
              fontSize = 10.sp,
              fontFamily = FontFamily.Monospace
            )
          }
          Spacer(modifier = Modifier.height(6.dp))
          Text(
            text = coachTextDisplay,
            color = Color.White,
            fontSize = 13.sp,
            lineHeight = 18.sp
          )
        }
      }
    }

    // 5. Bottom Mode Selector & Capture Shutter Panel
    Box(
      modifier = Modifier
        .align(Alignment.BottomCenter)
        .fillMaxWidth()
        .padding(bottom = 24.dp)
        .padding(horizontal = 16.dp),
      contentAlignment = Alignment.Center
    ) {
      Row(
        modifier = Modifier
          .clip(RoundedCornerShape(32.dp))
          .background(Color(0xD9121218))
          .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(32.dp))
          .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
      ) {
        ModeSelectorButton(text = "📐", active = currentMode == "geometric") {
          currentMode = "geometric"
          aiCritiqueText = null
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
        Spacer(modifier = Modifier.width(6.dp))
        ModeSelectorButton(text = "🌗", active = currentMode == "light-shadow") {
          currentMode = "light-shadow"
          aiCritiqueText = null
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
        Spacer(modifier = Modifier.width(12.dp))
        
        // Large Shutter
        Box(
          modifier = Modifier
            .size(54.dp)
            .clip(CircleShape)
            .background(Color.White)
            .border(4.dp, Color.White.copy(alpha = 0.3f), CircleShape)
            .clickable {
              view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
              // Simulated Photo Capture Flash could be hooked here
            },
          contentAlignment = Alignment.Center
        ) {
          Box(
            modifier = Modifier
              .size(44.dp)
              .clip(CircleShape)
              .border(2.dp, Color.Black, CircleShape)
          )
        }
        
        Spacer(modifier = Modifier.width(12.dp))
        ModeSelectorButton(text = "🎬", active = currentMode == "cinematic") {
          currentMode = "cinematic"
          aiCritiqueText = null
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
        Spacer(modifier = Modifier.width(6.dp))
        ModeSelectorButton(text = "⬜", active = currentMode == "minimalist") {
          currentMode = "minimalist"
          aiCritiqueText = null
          view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        }
      }
    }

    if (showApiKeyDialog) {
      AlertDialog(
        onDismissRequest = { showApiKeyDialog = false },
        title = { Text("Gemini Settings", color = Color.White) },
        text = {
          Column {
            Text("Please enter your Google Gemini API Key to run cloud composition critique:", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
            Spacer(modifier = Modifier.height(12.dp))
            TextField(
              value = geminiApiKey,
              onValueChange = { saveApiKey(it) },
              placeholder = { Text("Paste Gemini API Key here") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth()
            )
          }
        },
        confirmButton = {
          Button(
            onClick = { showApiKeyDialog = false },
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF00F2FE))
          ) {
            Text("Save", color = Color.Black, fontWeight = FontWeight.Bold)
          }
        },
        dismissButton = {
          TextButton(onClick = { showApiKeyDialog = false }) {
            Text("Cancel", color = Color.White.copy(alpha = 0.6f))
          }
        },
        containerColor = Color(0xFF121218),
        titleContentColor = Color.White,
        textContentColor = Color.White
      )
    }
  }
}

@Composable
fun GlassIconButton(text: String, onClick: () -> Unit) {
  Box(
    modifier = Modifier
      .size(40.dp)
      .clip(CircleShape)
      .background(Color(0xB3121218))
      .border(1.dp, Color.White.copy(alpha = 0.1f), CircleShape)
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center
  ) {
    Text(text = text, fontSize = 16.sp)
  }
}

@Composable
fun ModeSelectorButton(text: String, active: Boolean, onClick: () -> Unit) {
  Box(
    modifier = Modifier
      .size(36.dp)
      .clip(CircleShape)
      .background(if (active) Color(0x2600F2FE) else Color.Transparent)
      .border(1.dp, if (active) Color(0xFF00F2FE) else Color.Transparent, CircleShape)
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center
  ) {
    Text(text = text, fontSize = 14.sp)
  }
}

@Composable
fun PermissionDeniedScreen(onRequestPermission: () -> Unit) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color(0xFF070709))
      .padding(24.dp),
    contentAlignment = Alignment.Center
  ) {
    Column(
      horizontalAlignment = Alignment.CenterHorizontally
    ) {
      Text(
        text = "Camera Access Required",
        color = Color.White,
        fontSize = 20.sp,
        fontWeight = FontWeight.Bold
      )
      Spacer(modifier = Modifier.height(8.dp))
      Text(
        text = "Composition Master utilizes real-time image analysis to display framing overlays. Please grant camera permission to continue.",
        color = Color.White.copy(alpha = 0.6f),
        fontSize = 14.sp,
        lineHeight = 20.sp
      )
      Spacer(modifier = Modifier.height(24.dp))
      Button(
        onClick = onRequestPermission,
        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF00F2FE))
      ) {
        Text("Grant Permission", color = Color.Black, fontWeight = FontWeight.Bold)
      }
    }
  }
}

suspend fun invokeGeminiCritique(bitmap: Bitmap, apiKey: String): String = withContext(Dispatchers.IO) {
  try {
    // 1. Scale down bitmap slightly to make upload faster, using explicit getter calls to avoid Compose conflicts
    val scaled = Bitmap.createScaledBitmap(bitmap, 480, (480 * bitmap.getHeight() / bitmap.getWidth()), true)
    val outputStream = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.JPEG, 80, outputStream)
    val byteArray = outputStream.toByteArray()
    val base64Image = Base64.encodeToString(byteArray, Base64.NO_WRAP)

    // 2. Prepare JSON payload
    val inlineDataJson = JSONObject().apply {
      put("mimeType", "image/jpeg")
      put("data", base64Image)
    }
    val textPartJson = JSONObject().apply {
      put("text", "Critique the photographic composition of this image in one short, helpful sentence. Give practical guidance for framing improvements.")
    }
    val imagePartJson = JSONObject().apply {
      put("inlineData", inlineDataJson)
    }
    val partsArray = JSONArray().apply {
      put(textPartJson)
      put(imagePartJson)
    }
    val contentJson = JSONObject().apply {
      put("parts", partsArray)
    }
    val contentsArray = JSONArray().apply {
      put(contentJson)
    }
    val rootJson = JSONObject().apply {
      put("contents", contentsArray)
    }

    // 3. Make POST request to Gemini 3.5 Flash
    val url = URL("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=$apiKey")
    val conn = url.openConnection() as HttpURLConnection
    conn.requestMethod = "POST"
    conn.setRequestProperty("Content-Type", "application/json")
    conn.doOutput = true

    conn.outputStream.use { os ->
      val input = rootJson.toString().toByteArray(Charsets.UTF_8)
      os.write(input, 0, input.size)
    }

    if (conn.responseCode == 200) {
      val responseText = conn.inputStream.bufferedReader().use { it.readText() }
      val responseJson = JSONObject(responseText)
      val candidates = responseJson.getJSONArray("candidates")
      val parts = candidates.getJSONObject(0).getJSONObject("content").getJSONArray("parts")
      val critique = parts.getJSONObject(0).getString("text").trim()
      critique
    } else {
      val errText = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
      "API Error: ${conn.responseCode} - $errText"
    }
  } catch (e: Exception) {
    "AI Request failed: ${e.localizedMessage}"
  }
}

