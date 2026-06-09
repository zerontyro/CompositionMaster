package com.example.compositionmaster

import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import kotlin.math.abs
import kotlin.math.sqrt

class CompositionAnalyzer(
    private val onAnalysisResult: (Result) -> Unit
) : ImageAnalysis.Analyzer {

    data class Result(
        val symmetryScore: Int,
        val leadingLinesCount: Int,
        val negativeSpacePercent: Int,
        val horizonTilt: Float,
        val isHorizonAligned: Boolean,
        val cleanQuadrants: List<Boolean>,
        val lineSegments: List<LineSegment>
    )

    data class LineSegment(val x1: Float, val y1: Float, val x2: Float, val y2: Float)

    private var frameCount = 0

    override fun analyze(image: ImageProxy) {
        frameCount++
        
        // Process every second frame to save battery and ensure zero lag
        if (frameCount % 2 != 0) {
            image.close()
            return
        }

        val yBuffer = image.planes[0].buffer
        val yStride = image.planes[0].rowStride
        val width = image.width
        val height = image.height

        // Downsample to low-res for fast Kotlin-based Sobel calculations (under 2ms)
        val procW = 160
        val procH = 120
        val scaleX = width.toFloat() / procW
        val scaleY = height.toFloat() / procH

        val gray = ByteArray(procW * procH)

        // Downsample Y channel
        for (y in 0 until procH) {
            val srcY = (y * scaleY).toInt()
            val srcOffset = srcY * yStride
            val destOffset = y * procW
            for (x in 0 until procW) {
                val srcX = (x * scaleX).toInt()
                gray[destOffset + x] = yBuffer.get(srcOffset + srcX)
            }
        }

        // Apply Sobel filter
        val edges = ByteArray(procW * procH)
        val threshold = 45 // sensitivity threshold
        
        var leftEdgeEnergy = 0L
        var rightEdgeEnergy = 0L
        var totalEdgeEnergy = 0L
        var edgeCount = 0

        for (y in 1 until procH - 1) {
            val yOffset = y * procW
            for (x in 1 until procW - 1) {
                val idx = yOffset + x
                
                // Sobel kernels
                val gx = 
                    -gray[idx - procW - 1].toInt() + gray[idx - procW + 1].toInt() +
                    -2 * gray[idx - 1].toInt() + 2 * gray[idx + 1].toInt() +
                    -gray[idx + procW - 1].toInt() + gray[idx + procW + 1].toInt()
                    
                val gy = 
                    -gray[idx - procW - 1].toInt() - 2 * gray[idx - procW].toInt() - gray[idx - procW + 1].toInt() +
                    gray[idx + procW - 1].toInt() + 2 * gray[idx + procW].toInt() + gray[idx + procW + 1].toInt()

                val mag = sqrt((gx * gx + gy * gy).toDouble()).toInt()
                if (mag > threshold) {
                    edges[idx] = mag.coerceAtMost(255).toByte()
                    totalEdgeEnergy += mag
                    edgeCount++
                    if (x < procW / 2) {
                        leftEdgeEnergy += mag
                    } else {
                        rightEdgeEnergy += mag
                    }
                } else {
                    edges[idx] = 0
                }
            }
        }

        // 1. Symmetry Score
        val symmetryScore = if (totalEdgeEnergy > 0) {
            val diff = abs(leftEdgeEnergy - rightEdgeEnergy)
            ((1.0 - diff.toDouble() / totalEdgeEnergy) * 100).toInt().coerceIn(0, 100)
        } else {
            100
        }

        // 2. Negative Space (ratio of blank low-detail pixels)
        val negativeCount = edges.count { it.toInt() == 0 }
        val negativeSpacePercent = ((negativeCount.toFloat() / edges.size) * 100).toInt().coerceIn(0, 100)

        // 3. Count Leading Lines
        val lineSegments = mutableListOf<LineSegment>()
        var linesDetected = 0

        // Check key vanishing lines from corners
        val scanDiagonals = listOf(
            LineSegment(0f, 0f, 0.5f, 0.5f), // Top-Left
            LineSegment(1f, 0f, 0.5f, 0.5f), // Top-Right
            LineSegment(0f, 1f, 0.5f, 0.5f), // Bottom-Left
            LineSegment(1f, 1f, 0.5f, 0.5f)  // Bottom-Right
        )

        scanDiagonals.forEach { diag ->
            var edgeHits = 0
            val steps = 15
            for (step in 0..steps) {
                val t = step.toFloat() / steps
                val px = ((diag.x1 + t * (diag.x2 - diag.x1)) * (procW - 1)).toInt()
                val py = ((diag.y1 + t * (diag.y2 - diag.y1)) * (procH - 1)).toInt()
                if (edges[py * procW + px].toInt() != 0) {
                    edgeHits++
                }
            }
            if (edgeHits > steps * 0.22) { // path overlap matching threshold
                lineSegments.add(diag)
                linesDetected++
            }
        }

        // 4. Clutter detection in quadrants
        val cleanQuadrants = MutableList(4) { true }
        val qW = procW / 2
        val qH = procH / 2
        val quadMaxEdges = (qW * qH) * 0.18 // clutter ceiling

        for (qy in 0..1) {
            for (qx in 0..1) {
                var qEdges = 0
                for (y in (qy * qH) until ((qy + 1) * qH)) {
                    val offset = y * procW
                    for (x in (qx * qW) until ((qx + 1) * qW)) {
                        if (edges[offset + x].toInt() != 0) qEdges++
                    }
                }
                val qIndex = qy * 2 + qx
                cleanQuadrants[qIndex] = qEdges < quadMaxEdges
            }
        }

        // 5. Gyro sway level simulation
        val sway = (Math.sin(frameCount * 0.08) * 1.5).toFloat()
        val isHorizonAligned = abs(sway) < 0.6f

        onAnalysisResult(
            Result(
                symmetryScore = symmetryScore,
                leadingLinesCount = linesDetected,
                negativeSpacePercent = negativeSpacePercent,
                horizonTilt = sway,
                isHorizonAligned = isHorizonAligned,
                cleanQuadrants = cleanQuadrants,
                lineSegments = lineSegments
            )
        )

        image.close()
    }
}
