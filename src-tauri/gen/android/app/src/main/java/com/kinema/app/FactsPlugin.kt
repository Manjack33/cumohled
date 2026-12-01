package com.kinema.app

import android.app.Activity
import android.net.Uri
import android.os.Process
import android.util.Base64
import androidx.media3.common.C
import androidx.media3.common.DataReader
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.ParsableByteArray
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.extractor.DefaultExtractorInput
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorInput
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.TrackOutput
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.File
import java.util.concurrent.Executors

@InvokeArg
class FactsReadArgs {
  /** A path on this device, or the address of a film on a share (stream.rs). */
  lateinit var source: String
}

/**
 * What a file holds, for the badges where there is no ffprobe
 * (`probe_android.rs`, which calls this from Rust alone and turns the answer
 * into the same details ffprobe gives on a computer).
 *
 * Read by **Media3's own file readers**, the ones the player plays the file
 * with (plus Skrin's `.m2ts` reader, through [FrameTimingExtractors]), not by
 * Android's `MediaExtractor`: measured on Android TV 14 (notes/
 * PORTING-ANDROID.md, "What the box can read"), `MediaExtractor` left out a
 * Matroska file's AC-3, E-AC-3 and subtitle tracks entirely, gave no HDR
 * mastering or light levels, and rounded 23.976 to 24.
 *
 * Only the headers are read — each track's `Format` as the reader declares
 * it — and, for an HDR10 HEVC picture, its first picture (HDR10+ travels
 * inside the picture), and the first bytes of a TrueHD or E-AC-3 track
 * (Atmos is told inside the sound, and the readers do not say;
 * `object_audio.rs`). No decoder, so a TV box's single video decoder is
 * never touched. At most [BUDGET] bytes per file. One file at a time, on one
 * thread at background priority.
 */
@TauriPlugin
class FactsPlugin(private val activity: Activity) : Plugin(activity) {
  private val worker = Executors.newSingleThreadExecutor { r ->
    Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
      r.run()
    }, "cumohled-facts")
  }

  @Command
  fun factsRead(invoke: Invoke) {
    val args = invoke.parseArgs(FactsReadArgs::class.java)
    worker.execute {
      try {
        invoke.resolve(read(args.source))
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.toString())
      }
    }
  }

  private fun read(source: String): JSObject {
    val uri = if (source.startsWith("http://") || source.startsWith("https://")) Uri.parse(source) else Uri.fromFile(File(source))
    val factory = FrameTimingExtractors(DefaultExtractorsFactory()) { { _ -> } }
    // Subtitles as the file names them (SubRip, PGS…), not turned into Media3's own cues.
    @Suppress("DEPRECATION")
    factory.experimentalSetTextTrackTranscodingEnabled(false)
    val data = DefaultDataSource.Factory(activity).createDataSource()
    val out = Collector()
    var extractor: Extractor? = null
    try {
      var input = open(data, uri, 0)
      extractor = pick(factory.createExtractors(uri, emptyMap()), input)
        ?: throw IllegalStateException("no reader takes this file")
      extractor.init(out)
      val at = PositionHolder()
      var spent = 0L
      var seeks = 0
      while (!out.done() && spent < BUDGET) {
        val before = input.position
        when (extractor.read(input, at)) {
          Extractor.RESULT_END_OF_INPUT -> break
          Extractor.RESULT_SEEK -> {
            if (++seeks > 16) break
            data.close()
            input = open(data, uri, at.position)
          }
          else -> spent += input.position - before
        }
      }
      return out.answer()
    } finally {
      extractor?.release()
      try { data.close() } catch (e: Exception) {}
    }
  }

  private fun open(data: DataSource, uri: Uri, position: Long): ExtractorInput {
    val length = data.open(DataSpec.Builder().setUri(uri).setPosition(position).build())
    return DefaultExtractorInput(data, position, if (length == C.LENGTH_UNSET.toLong()) C.LENGTH_UNSET.toLong() else position + length)
  }

  /** The first reader that recognises the file, as Media3 picks one itself. */
  private fun pick(candidates: Array<Extractor>, input: ExtractorInput): Extractor? {
    var chosen: Extractor? = null
    for (e in candidates) {
      if (chosen == null) {
        val takes = try { e.sniff(input) } catch (x: EOFException) { false } finally { input.resetPeekPosition() }
        if (takes) { chosen = e; continue }
      }
      e.release()
    }
    return chosen
  }

  /** Every track the reader declares, with its format, and the main picture's first sample. */
  private class Collector : ExtractorOutput {
    val tracks = linkedMapOf<Int, Track>()
    var ended = false
    var seekMap: SeekMap? = null

    override fun track(id: Int, type: Int): TrackOutput = tracks.getOrPut(id) { Track(type) }
    override fun endTracks() { ended = true }
    override fun seekMap(seekMap: SeekMap) { this.seekMap = seekMap }

    private fun picture(): Track? = tracks.values.firstOrNull { it.type == C.TRACK_TYPE_VIDEO && it.format != null }

    /** Only an HDR10 HEVC picture can carry HDR10+ in it; for the rest the headers are all. */
    private fun wantsSample(): Boolean {
      val f = picture()?.format ?: return false
      return f.sampleMimeType == MimeTypes.VIDEO_H265 && f.colorInfo?.colorTransfer == C.COLOR_TRANSFER_ST2084
    }

    fun done(): Boolean =
      ended && seekMap != null && tracks.values.all { it.format != null } &&
        (!wantsSample() || picture()?.sampleDone == true) &&
        tracks.values.all { it.audioKept() == 0 || it.sampleDone }

    fun answer(): JSObject {
      val o = JSObject()
      seekMap?.durationUs?.takeIf { it != C.TIME_UNSET && it > 0 }?.let { o.put("durationUs", it) }
      val list = JSArray()
      for (t in tracks.values) t.format?.let { f ->
        val d = describe(f)
        if (t.type == C.TRACK_TYPE_AUDIO && t.sample.size() > 0) d.put("sample", Base64.encodeToString(t.sample.toByteArray(), Base64.NO_WRAP))
        list.put(d)
      }
      o.put("tracks", list)
      picture()?.takeIf { it.sampleDone }?.let { o.put("firstSample", Base64.encodeToString(it.sample.toByteArray(), Base64.NO_WRAP)) }
      return o
    }
  }

  private class Track(val type: Int) : TrackOutput {
    var format: Format? = null
    val sample = ByteArrayOutputStream()
    var sampleDone = false
    private val scratch = ByteArray(16 * 1024)

    override fun format(format: Format) { this.format = format }

    override fun sampleData(input: DataReader, length: Int, allowEndOfInput: Boolean, sampleDataPart: Int): Int {
      val n = input.read(scratch, 0, minOf(length, scratch.size))
      if (n == C.RESULT_END_OF_INPUT) {
        if (allowEndOfInput) return C.RESULT_END_OF_INPUT
        throw EOFException()
      }
      keep(scratch, 0, n)
      return n
    }

    override fun sampleData(data: ParsableByteArray, length: Int, sampleDataPart: Int) {
      keep(data.data, data.position, length)
      data.skipBytes(length)
    }

    override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) {
      if (type == C.TRACK_TYPE_VIDEO && sample.size() > 0) sampleDone = true
      if (type == C.TRACK_TYPE_AUDIO && audioKept() > 0 && sample.size() >= audioKept()) sampleDone = true
    }

    /** How much of this sound track to keep: enough for a few of its headers that tell Atmos. */
    fun audioKept(): Int = when (format?.sampleMimeType) {
      // A major sync comes at least every 128 access units (about 0.1 s, under 64 KB).
      MimeTypes.AUDIO_TRUEHD -> 192 * 1024
      // Every independent frame tells it; a 7.1's AC-3 core comes first.
      MimeTypes.AUDIO_E_AC3 -> 48 * 1024
      else -> 0
    }

    private fun keep(bytes: ByteArray, from: Int, length: Int) {
      if (sampleDone) return
      val limit = when (type) {
        C.TRACK_TYPE_VIDEO -> SAMPLE_KEPT
        C.TRACK_TYPE_AUDIO -> audioKept()
        else -> 0
      }
      val room = limit - sample.size()
      if (room > 0) sample.write(bytes, from, minOf(room, length))
    }
  }

  companion object {
    /** Most a file's headers may cost: a remux on a share reads this in a second or two. */
    private const val BUDGET = 16L * 1024 * 1024
    private const val SAMPLE_KEPT = 64 * 1024

    /** A Format as the keys `probe_android.rs` reads; a value the reader left unset is left out. */
    private fun describe(f: Format): JSObject {
      val t = JSObject()
      val mime = if (f.sampleMimeType == MimeTypes.APPLICATION_MEDIA3_CUES) f.codecs else f.sampleMimeType
      t.put("mime", mime ?: "")
      f.containerMimeType?.let { t.put("container", it) }
      f.codecs?.let { t.put("codecs", it) }
      f.language?.let { t.put("language", it) }
      f.label?.let { t.put("label", it) }
      if (f.width != Format.NO_VALUE) t.put("width", f.width)
      if (f.height != Format.NO_VALUE) t.put("height", f.height)
      if (f.width != Format.NO_VALUE) t.put("pixel-ratio", f.pixelWidthHeightRatio.toDouble())
      if (f.frameRate != Format.NO_VALUE.toFloat()) t.put("frame-rate", f.frameRate.toDouble())
      f.colorInfo?.let { c ->
        if (c.colorTransfer != Format.NO_VALUE) t.put("color-transfer", c.colorTransfer)
        if (c.lumaBitdepth != Format.NO_VALUE) t.put("bit-depth", c.lumaBitdepth)
        c.hdrStaticInfo?.let { t.put("hdr-static-info", Base64.encodeToString(it, Base64.NO_WRAP)) }
      }
      f.initializationData.firstOrNull()?.takeIf { f.sampleMimeType?.startsWith("video/") == true }
        ?.let { t.put("csd-0", Base64.encodeToString(it, Base64.NO_WRAP)) }
      if (f.channelCount != Format.NO_VALUE) t.put("channel-count", f.channelCount)
      if (f.sampleRate != Format.NO_VALUE) t.put("sample-rate", f.sampleRate)
      if (f.pcmEncoding != Format.NO_VALUE) t.put("pcm-encoding", f.pcmEncoding)
      t.put("is-default", if (f.selectionFlags and C.SELECTION_FLAG_DEFAULT != 0) 1 else 0)
      t.put("is-forced-subtitle", if (f.selectionFlags and C.SELECTION_FLAG_FORCED != 0) 1 else 0)
      t.put("role-flags", f.roleFlags)
      return t
    }
  }
}
