package expo.modules.flushyplaces

import android.content.pm.PackageManager
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.tasks.Task
import com.google.android.libraries.places.api.Places
import com.google.android.libraries.places.api.model.Place
import com.google.android.libraries.places.api.model.RectangularBounds
import com.google.android.libraries.places.api.net.FetchPlaceRequest
import com.google.android.libraries.places.api.net.FetchPlaceResponse
import com.google.android.libraries.places.api.net.FindAutocompletePredictionsRequest
import com.google.android.libraries.places.api.net.FindAutocompletePredictionsResponse
import com.google.android.libraries.places.api.net.PlacesClient
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Bọc Google Places SDK for Android: autocomplete địa chỉ + lấy toạ độ địa điểm.
// Dùng lại đúng API key Maps (com.google.android.geo.API_KEY) đã nhúng trong
// Manifest — key này bị giới hạn theo Android app nên chỉ SDK native gọi được,
// không thể gọi REST web service từ server/app.
class FlushyPlacesModule : Module() {
  private var client: PlacesClient? = null
  private var usingNewApi = false

  private fun apiKey(): String {
    val context = appContext.reactContext
      ?: throw IllegalStateException("React context chưa sẵn sàng")
    val info = context.packageManager.getApplicationInfo(
      context.packageName,
      PackageManager.GET_META_DATA
    )
    return info.metaData?.getString("com.google.android.geo.API_KEY")
      ?: throw IllegalStateException("Thiếu com.google.android.geo.API_KEY trong AndroidManifest")
  }

  private fun ensureClient(useNewApi: Boolean): PlacesClient {
    val context = appContext.reactContext
      ?: throw IllegalStateException("React context chưa sẵn sàng")
    val app = context.applicationContext
    if (client != null && usingNewApi == useNewApi) return client!!
    if (useNewApi) {
      Places.initializeWithNewPlacesApiEnabled(app, apiKey())
    } else {
      Places.initialize(app, apiKey())
    }
    usingNewApi = useNewApi
    return Places.createClient(app).also { client = it }
  }

  // Chạy task Places với backend legacy; nếu bị từ chối (API legacy chưa bật
  // trong GCP) thì tự chuyển sang Places API (New) và thử lại một lần.
  private fun <T> run(promise: Promise, task: (PlacesClient) -> Task<T>, conv: (T) -> Any?) {
    try {
      task(ensureClient(usingNewApi))
        .addOnSuccessListener { r -> promise.resolve(conv(r)) }
        .addOnFailureListener { e ->
          if (!usingNewApi) {
            try {
              task(ensureClient(true))
                .addOnSuccessListener { r -> promise.resolve(conv(r)) }
                .addOnFailureListener { e2 ->
                  promise.reject("E_PLACES", e2.message ?: "Places lỗi", e2)
                }
            } catch (e3: Exception) {
              promise.reject("E_PLACES", e3.message ?: "Places lỗi", e3)
            }
          } else {
            promise.reject("E_PLACES", e.message ?: "Places lỗi", e)
          }
        }
    } catch (e: Exception) {
      promise.reject("E_PLACES", e.message ?: "Places lỗi", e)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("FlushyPlaces")

    AsyncFunction("autocomplete") { query: String, latitude: Double?, longitude: Double?, promise: Promise ->
      val builder = FindAutocompletePredictionsRequest.builder().setQuery(query)
      if (latitude != null && longitude != null) {
        val d = 0.2 // ~22km quanh vị trí hiện tại để ưu tiên gợi ý gần
        builder.setLocationBias(
          RectangularBounds.newInstance(
            LatLng(latitude - d, longitude - d),
            LatLng(latitude + d, longitude + d)
          )
        )
      }
      val request = builder.build()
      run<FindAutocompletePredictionsResponse>(
        promise,
        { c -> c.findAutocompletePredictions(request) },
        { response ->
          response.autocompletePredictions.map { p ->
            mapOf(
              "placeId" to p.placeId,
              "primary" to p.getPrimaryText(null).toString(),
              "secondary" to p.getSecondaryText(null).toString(),
              "description" to p.getFullText(null).toString()
            )
          }
        }
      )
    }

    AsyncFunction("placeDetails") { placeId: String, promise: Promise ->
      val fields = listOf(
        Place.Field.ID,
        Place.Field.DISPLAY_NAME,
        Place.Field.FORMATTED_ADDRESS,
        Place.Field.LOCATION
      )
      val request = FetchPlaceRequest.newInstance(placeId, fields)
      run<FetchPlaceResponse>(
        promise,
        { c -> c.fetchPlace(request) },
        { response ->
          val place = response.place
          mapOf(
            "placeId" to place.id,
            "name" to place.displayName,
            "address" to place.formattedAddress,
            "latitude" to place.location?.latitude,
            "longitude" to place.location?.longitude
          )
        }
      )
    }
  }
}
