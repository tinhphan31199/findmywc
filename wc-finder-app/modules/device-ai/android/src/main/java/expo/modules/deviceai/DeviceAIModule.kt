package expo.modules.deviceai

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Expo Module `DeviceAI` — xem SPECIFICATION – WCFinder Gemini Nano Auto Detection §4.2.
 * JS không được tự suy ra trạng thái thiết bị; mọi câu trả lời đi qua đây.
 */
class DeviceAIModule : Module() {
  private val manager: DeviceAIManager by lazy { DeviceAIManager() }
  private val voiceManager: VoiceSearchManager by lazy { VoiceSearchManager() }

  override fun definition() =
    ModuleDefinition {
      Name("DeviceAI")

      AsyncFunction("checkAvailability") { promise: Promise ->
        manager.checkAvailability { promise.resolve(it.toResult()) }
      }

      AsyncFunction("recheckAvailability") { promise: Promise ->
        manager.checkAvailability { promise.resolve(it.toResult()) }
      }

      AsyncFunction("generateContent") { prompt: String, promise: Promise ->
        manager.generate(
          prompt,
          onText = { text -> promise.resolve(mapOf("text" to text)) },
          onError = { code, message -> promise.reject(code, message, null) },
        )
      }

      AsyncFunction("startVoiceRecognition") { languageTag: String, promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject("E_VOICE_FAILED", "Không truy cập được ngữ cảnh ứng dụng.", null)
        } else {
          voiceManager.start(context, languageTag, promise)
        }
      }

      AsyncFunction("stopVoiceRecognition") {
        voiceManager.stop()
      }

      AsyncFunction("cancelVoiceRecognition") {
        voiceManager.cancel()
      }

      OnDestroy {
        voiceManager.shutdown()
        manager.shutdown()
      }
    }

  private fun Availability.toResult(): Map<String, Any?> =
    mapOf(
      "supported" to status.supported,
      "available" to status.available,
      "status" to status.name,
      "message" to message,
    )
}
