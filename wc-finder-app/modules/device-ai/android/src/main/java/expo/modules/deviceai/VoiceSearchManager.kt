package expo.modules.deviceai

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import expo.modules.kotlin.Promise
import java.util.Locale

/**
 * Nhận câu hỏi bằng giọng nói qua SpeechRecognizer của Android.
 * Mỗi phiên chỉ sống trong lúc nghe; recognizer luôn được destroy sau khi
 * có kết quả/lỗi/hủy để nhả micro. Mọi thao tác chạy trên main thread.
 */
class VoiceSearchManager {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var pending: Promise? = null
  private var listening = false
  private var sessionId = 0

  fun start(context: Context, languageTag: String, promise: Promise) {
    val appContext = context.applicationContext
    main.post {
      abortPending()
      if (
        appContext.checkSelfPermission(Manifest.permission.RECORD_AUDIO) !=
        PackageManager.PERMISSION_GRANTED
      ) {
        promise.reject(CODE_PERMISSION, "Flushy chưa được cấp quyền micro.", null)
        return@post
      }
      if (!SpeechRecognizer.isRecognitionAvailable(appContext)) {
        promise.reject(
          CODE_UNAVAILABLE,
          "Thiết bị chưa có dịch vụ nhận diện giọng nói. Hãy bật dịch vụ nhận diện trong Cài đặt nhé.",
          null,
        )
        return@post
      }

      val id = ++sessionId
      val localeTag = normalizeLanguage(languageTag)
      pending = promise
      listening = true
      try {
        val speech = SpeechRecognizer.createSpeechRecognizer(appContext)
        recognizer = speech
        speech.setRecognitionListener(listenerFor(id))
        speech.startListening(buildIntent(appContext, localeTag))
        Log.d(TAG, "voice listening started ($localeTag)")
      } catch (t: Throwable) {
        Log.e(TAG, "startListening failed: ${t.message}", t)
        finishError(id, CODE_FAILED, "Không khởi động được nhận diện giọng nói. Thử lại nhé.")
      }
    }
  }

  fun stop() {
    main.post {
      if (!listening) return@post
      try {
        recognizer?.stopListening()
      } catch (t: Throwable) {
        Log.e(TAG, "stopListening failed: ${t.message}", t)
        finishError(sessionId, CODE_FAILED, "Không nhận diện được giọng nói, thử lại nhé.")
      }
    }
  }

  fun cancel() {
    runOnMain { abortPending() }
  }

  fun shutdown() {
    runOnMain { abortPending() }
  }

  private fun runOnMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post(block)
  }

  private fun normalizeLanguage(languageTag: String): String {
    val candidate = languageTag.trim().ifBlank { DEFAULT_LANGUAGE }
    val locale = Locale.forLanguageTag(candidate)
    return if (locale.language.isBlank()) DEFAULT_LANGUAGE else locale.toLanguageTag()
  }

  private fun buildIntent(context: Context, localeTag: String): Intent =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, localeTag)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
      putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
    }

  private fun listenerFor(id: Int) =
    object : RecognitionListener {
      private fun isActive(): Boolean = id == sessionId && listening

      override fun onReadyForSpeech(params: Bundle?) {
        if (isActive()) Log.d(TAG, "voice ready for speech")
      }

      override fun onBeginningOfSpeech() {}

      override fun onRmsChanged(rmsdB: Float) {}

      override fun onBufferReceived(buffer: ByteArray?) {}

      override fun onEndOfSpeech() {}

      override fun onError(error: Int) {
        if (!isActive()) return
        val (code, message) = mapError(error)
        Log.w(TAG, "voice error $error -> $code")
        finishError(id, code, message)
      }

      override fun onResults(results: Bundle?) {
        if (!isActive()) return
        val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = texts?.firstOrNull { !it.isNullOrBlank() }?.trim().orEmpty()
        if (text.isEmpty()) {
          finishError(id, CODE_NO_MATCH, "Không nghe rõ, bạn thử nói lại nhé.")
        } else {
          finishSuccess(id, text)
        }
      }

      override fun onPartialResults(partialResults: Bundle?) {}

      override fun onEvent(eventType: Int, params: Bundle?) {}
    }

  private fun mapError(error: Int): Pair<String, String> =
    when (error) {
      SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
        CODE_PERMISSION to "Flushy chưa được cấp quyền micro."

      SpeechRecognizer.ERROR_NETWORK,
      SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
        CODE_NETWORK to "Không kết nối được dịch vụ nhận diện giọng nói. Kiểm tra mạng rồi thử lại nhé."

      SpeechRecognizer.ERROR_NO_MATCH ->
        CODE_NO_MATCH to "Không nghe rõ, bạn thử nói lại nhé."

      SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
        CODE_TIMEOUT to "Mình chưa nghe thấy giọng nói. Chạm micro và thử lại nhé."

      SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
        CODE_BUSY to "Bộ nhận diện giọng nói đang bận, thử lại sau một chút nhé."

      SpeechRecognizer.ERROR_SERVER,
      SpeechRecognizer.ERROR_SERVER_DISCONNECTED,
      SpeechRecognizer.ERROR_TOO_MANY_REQUESTS ->
        CODE_SERVER to "Dịch vụ nhận diện giọng nói đang gặp lỗi, thử lại nhé."

      SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED,
      SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
        CODE_LANGUAGE to "Thiết bị chưa hỗ trợ nhận diện tiếng Việt. Bạn có thể nhập câu hỏi bằng bàn phím nhé."

      SpeechRecognizer.ERROR_CLIENT ->
        CODE_CANCELLED to "Đã dừng nghe giọng nói."

      else ->
        CODE_FAILED to "Không nhận diện được giọng nói, thử lại nhé."
    }

  private fun finishSuccess(expectedId: Int, text: String) {
    if (expectedId != sessionId) return
    val promise = pending ?: return
    pending = null
    listening = false
    sessionId += 1
    releaseRecognizer()
    promise.resolve(mapOf("text" to text))
  }

  private fun finishError(expectedId: Int, code: String, message: String) {
    if (expectedId != sessionId) return
    val promise = pending
    pending = null
    listening = false
    sessionId += 1
    releaseRecognizer()
    promise?.reject(code, message, null)
  }

  private fun abortPending() {
    val promise = pending
    pending = null
    listening = false
    sessionId += 1
    releaseRecognizer()
    promise?.reject(CODE_CANCELLED, "Đã dừng nghe giọng nói.", null)
  }

  private fun releaseRecognizer() {
    val speech = recognizer ?: return
    recognizer = null
    try {
      speech.cancel()
    } catch (_: Throwable) {
      // Recognizer có thể đã bị hệ thống hủy; bỏ qua khi dọn dẹp.
    }
    try {
      speech.destroy()
    } catch (_: Throwable) {
      // destroy chỉ giải phóng tài nguyên nội bộ.
    }
  }

  companion object {
    private const val TAG = "VoiceSearchManager"
    const val DEFAULT_LANGUAGE = "vi-VN"

    const val CODE_PERMISSION = "E_VOICE_PERMISSION"
    const val CODE_UNAVAILABLE = "E_VOICE_UNAVAILABLE"
    const val CODE_CANCELLED = "E_VOICE_CANCELLED"
    const val CODE_NO_MATCH = "E_VOICE_NO_MATCH"
    const val CODE_TIMEOUT = "E_VOICE_TIMEOUT"
    const val CODE_NETWORK = "E_VOICE_NETWORK"
    const val CODE_BUSY = "E_VOICE_BUSY"
    const val CODE_SERVER = "E_VOICE_SERVER"
    const val CODE_LANGUAGE = "E_VOICE_LANGUAGE"
    const val CODE_FAILED = "E_VOICE_FAILED"
  }
}
