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

      OnDestroy {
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
