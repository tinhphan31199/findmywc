package expo.modules.deviceai

import android.os.Build
import android.os.Handler
import android.os.Looper
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Trạng thái WCFinder theo spec §3.1 (map từ FeatureStatus của ML Kit). */
enum class DeviceAIStatus {
  READY,
  NOT_READY,
  NOT_SUPPORTED,
  ERROR,
  ;

  val supported: Boolean
    get() = this == READY || this == NOT_READY

  val available: Boolean
    get() = this == READY
}

data class Availability(
  val status: DeviceAIStatus,
  val message: String,
)

/**
 * Bọc Google ML Kit GenAI Prompt API (Gemini Nano qua AICore).
 * Mọi lời gọi SDK chạy trên Dispatchers.IO — checkStatus và inference đều
 * có thể chặn vài trăm ms nên không được chạy trên UI thread (spec §4.3).
 */
class DeviceAIManager {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val main = Handler(Looper.getMainLooper())

  @Volatile
  private var model: GenerativeModel? = null

  private fun client(): GenerativeModel =
    model ?: synchronized(this) {
      model ?: Generation.getClient().also { model = it }
    }

  fun isPlatformCapable(): Boolean = Build.VERSION.SDK_INT >= MIN_SDK

  fun checkAvailability(onResult: (Availability) -> Unit) {
    if (!isPlatformCapable()) {
      onResult(
        Availability(
          DeviceAIStatus.NOT_SUPPORTED,
          "Gemini Nano requires Android 8.0 (API ${MIN_SDK}+)",
        )
      )
      return
    }
    scope.launch {
      val result = readStatus()
      main.post { onResult(result) }
    }
  }

  /** Đọc trạng thái model; dùng lại cho luồng "inference lỗi -> kiểm tra lại". */
  private fun readStatus(): Availability =
    try {
      when (client().checkStatus()) {
        FeatureStatus.AVAILABLE ->
          Availability(DeviceAIStatus.READY, "Gemini Nano is ready")

        FeatureStatus.DOWNLOADABLE ->
          Availability(
            DeviceAIStatus.NOT_READY,
            "Gemini Nano is downloadable but not installed yet",
          )

        FeatureStatus.DOWNLOADING ->
          Availability(DeviceAIStatus.NOT_READY, "Gemini Nano is still downloading")

        FeatureStatus.UNAVAILABLE ->
          // Không khẳng định phần cứng: AICore có thể chưa kịp tải cấu hình.
          Availability(
            DeviceAIStatus.NOT_SUPPORTED,
            "Gemini Nano is not available on this device right now",
          )

        else ->
          Availability(DeviceAIStatus.ERROR, "Unknown Gemini Nano feature status")
      }
    } catch (t: Throwable) {
      releaseModel()
      Availability(
        DeviceAIStatus.ERROR,
        t.message ?: "Failed to check Gemini Nano status",
      )
    }

  fun generate(
    prompt: String,
    onText: (String) -> Unit,
    onError: (code: String, message: String) -> Unit,
  ) {
    if (!isPlatformCapable()) {
      onError(CODE_UNSUPPORTED, "Gemini Nano requires Android 8.0 (API ${MIN_SDK}+)")
      return
    }
    scope.launch {
      val status = readStatus()
      if (status.status != DeviceAIStatus.READY) {
        // Spec §6: không gọi inference khi model chưa sẵn sàng.
        main.post {
          onError(
            if (status.status == DeviceAIStatus.NOT_READY) CODE_NOT_READY else CODE_UNAVAILABLE,
            status.message,
          )
        }
        return@launch
      }
      try {
        val response = client().generateContent(prompt)
        val text =
          response.candidates
            .firstOrNull { !it.text.isNullOrEmpty() }
            ?.text.orEmpty()
        main.post { onText(text) }
      } catch (t: Throwable) {
        // AICore binding/feature errors thường hết sau khi model tải xong cấu
        // hình; JS sẽ recheck availability rồi khoá AI Search nếu còn lỗi.
        releaseModel()
        val message = t.message ?: "Gemini Nano inference failed"
        main.post { onError(CODE_INFERENCE_FAILED, message) }
      }
    }
  }

  /** Đóng tài nguyên model khi module bị hủy (spec §4.3). */
  fun shutdown() {
    scope.cancel()
    releaseModel()
  }

  private fun releaseModel() {
    val current = model ?: return
    model = null
    try {
      current.close()
    } catch (_: Throwable) {
      // close chỉ giải phóng tài nguyên nội bộ, không ảnh hưởng người dùng.
    }
  }

  companion object {
    /** ML Kit GenAI Prompt API là API 26+. */
    const val MIN_SDK = Build.VERSION_CODES.O

    const val CODE_UNSUPPORTED = "E_DEVICE_AI_UNSUPPORTED"
    const val CODE_NOT_READY = "E_DEVICE_AI_NOT_READY"
    const val CODE_UNAVAILABLE = "E_DEVICE_AI_UNAVAILABLE"
    const val CODE_INFERENCE_FAILED = "E_DEVICE_AI_INFERENCE_FAILED"
    const val CODE_BUSY = "E_DEVICE_AI_BUSY"
  }
}
