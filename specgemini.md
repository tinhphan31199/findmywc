import os
from google import genai
from google.genai import types

def get_public_toilets(location: str):
    # Khởi tạo client Gemini
    client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

    prompt = f"""
    Hãy tìm danh sách các nhà vệ sinh công cộng (WC) đang hoạt động tại hoặc gần khu vực: {location}.
    Với mỗi địa điểm, hãy trả về các thông tin sau dưới dạng cấu trúc rõ ràng:
    - Tên địa điểm / Nhà vệ sinh
    - Địa chỉ chính xác
    - Giờ mở cửa (nếu có)
    - Mô tả ngắn / Điểm cần lưu ý (miễn phí, nằm trong công viên, cây xăng, v.v.)
    """

    # Cấu hình bật Google Search Grounding để Gemini tra cứu dữ liệu thời gian thực
    config = types.GenerateContentConfig(
        tools=[{"google_search": {}}],  # Sử dụng công cụ tìm kiếm của Google
        temperature=0.2,               # Đặt nhiệt độ thấp để dữ liệu chính xác hơn
    )

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=config,
        )
        
        print(f"=== KẾT QUẢ TÌM KIẾM WC TẠI: {location} ===\n")
        print(response.text)
        
    except Exception as e:
        print(f"Lỗi khi truy vấn API: {e}")

if __name__ == "__main__":
    # Ví dụ tìm kiếm tại Quận 1, TP. Hồ Chí Minh
    search_location = "Quận 1, TP. Hồ Chí Minh"
    get_public_toilets(search_location)