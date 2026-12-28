"""create affiliate product catalog and tracking tables

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-28
"""
from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS affiliate_categories (
            id uuid PRIMARY KEY,
            slug varchar(80) NOT NULL UNIQUE,
            name varchar(150) NOT NULL,
            description text,
            image_key varchar(100),
            display_order integer NOT NULL DEFAULT 0,
            status varchar(20) NOT NULL DEFAULT 'ACTIVE',
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_affiliate_categories_status
                CHECK (status IN ('ACTIVE', 'HIDDEN'))
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_categories_status "
        "ON affiliate_categories (status, display_order)"
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS affiliate_providers (
            id uuid PRIMARY KEY,
            slug varchar(80) NOT NULL UNIQUE,
            name varchar(150) NOT NULL,
            website_url varchar(500) NOT NULL,
            allowed_domains text NOT NULL,
            status varchar(20) NOT NULL DEFAULT 'ACTIVE',
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_affiliate_providers_status
                CHECK (status IN ('ACTIVE', 'HIDDEN'))
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_providers_status "
        "ON affiliate_providers (status)"
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS affiliate_products (
            id uuid PRIMARY KEY,
            category_id uuid NOT NULL
                REFERENCES affiliate_categories (id) ON DELETE RESTRICT,
            provider_id uuid NOT NULL
                REFERENCES affiliate_providers (id) ON DELETE RESTRICT,
            name varchar(200) NOT NULL,
            slug varchar(120) NOT NULL UNIQUE,
            short_description varchar(500) NOT NULL,
            description text,
            image_key varchar(100),
            image_url text,
            affiliate_url text NOT NULL,
            price_original bigint,
            price_sale bigint,
            commission_rate numeric(5, 2),
            reason varchar(300) NOT NULL,
            cta_label varchar(60) NOT NULL DEFAULT 'Xem ưu đãi',
            featured boolean NOT NULL DEFAULT false,
            display_order integer NOT NULL DEFAULT 0,
            status varchar(20) NOT NULL DEFAULT 'ACTIVE',
            starts_at timestamptz,
            ends_at timestamptz,
            created_by varchar(255),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_affiliate_products_status
                CHECK (status IN ('ACTIVE', 'HIDDEN')),
            CONSTRAINT ck_affiliate_products_price_original
                CHECK (price_original IS NULL OR price_original >= 0),
            CONSTRAINT ck_affiliate_products_price_sale
                CHECK (price_sale IS NULL OR price_sale >= 0),
            CONSTRAINT ck_affiliate_products_price_order
                CHECK (price_original IS NULL OR price_sale IS NULL
                    OR price_sale <= price_original),
            CONSTRAINT ck_affiliate_products_commission
                CHECK (commission_rate IS NULL
                    OR (commission_rate >= 0 AND commission_rate <= 100)),
            CONSTRAINT ck_affiliate_products_window
                CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_products_category "
        "ON affiliate_products (category_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_products_provider "
        "ON affiliate_products (provider_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_products_status "
        "ON affiliate_products (status, display_order)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_products_featured "
        "ON affiliate_products (featured)"
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS affiliate_events (
            id bigserial PRIMARY KEY,
            product_id uuid NOT NULL
                REFERENCES affiliate_products (id) ON DELETE CASCADE,
            event_type varchar(20) NOT NULL,
            user_id varchar(255),
            source varchar(60),
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_affiliate_events_type
                CHECK (event_type IN ('VIEW', 'CLICK'))
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_events_product_type "
        "ON affiliate_events (product_id, event_type)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_affiliate_events_type_created "
        "ON affiliate_events (event_type, created_at)"
    )

    # Danh mục khởi đầu: đủ dùng ngay sau khi nâng cấp, admin có thể sửa/xoá.
    op.execute(
        """
        INSERT INTO affiliate_categories
            (id, slug, name, description, image_key, display_order, status)
        VALUES
            ('11111111-1111-4111-8111-111111111111', 'wc-cuu-ho',
             'Bộ cứu hộ khi đi WC công cộng',
             'Những món nhỏ gọn giúp bạn tự tin và sạch sẽ khi dùng WC ngoài đường.',
             'AFFILIATE_COLLECTION_WC', 1, 'ACTIVE'),
            ('22222222-2222-4222-8222-222222222222', 'du-lich-2-ngay',
             'Bộ du lịch 2 ngày',
             'Đủ gọn cho một chuyến đi ngắn, đủ đầy cho hai ngày thoải mái.',
             'AFFILIATE_COLLECTION_TRAVEL', 2, 'ACTIVE'),
            ('33333333-3333-4333-8333-333333333333', 'phu-kien-xe-may',
             'Phụ kiện cho chuyến đi xe máy',
             'Những món hữu ích cho cung đường xe máy thêm an toàn và nhẹ nhàng.',
             'AFFILIATE_COLLECTION_MOTO', 3, 'ACTIVE')
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO affiliate_providers
            (id, slug, name, website_url, allowed_domains, status)
        VALUES
            ('a1111111-1111-4111-8111-111111111111', 'shopee', 'Shopee',
             'https://shopee.vn/', 'shopee.vn', 'ACTIVE'),
            ('a2222222-2222-4222-8222-222222222222', 'tiki', 'Tiki',
             'https://tiki.vn/', 'tiki.vn', 'ACTIVE'),
            ('a3333333-3333-4333-8333-333333333333', 'lazada', 'Lazada',
             'https://www.lazada.vn/', 'lazada.vn', 'ACTIVE'),
            ('a4444444-4444-4444-8444-444444444444', 'long-chau', 'Nhà thuốc Long Châu',
             'https://nhathuoclongchau.com.vn/', 'nhathuoclongchau.com.vn', 'ACTIVE'),
            ('a5555555-5555-4555-8555-555555555555', 'the-gioi-di-dong', 'Thế Giới Di Động',
             'https://www.thegioididong.com/', 'thegioididong.com', 'ACTIVE')
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO affiliate_products (
            id, category_id, provider_id, name, slug, short_description,
            description, image_key, affiliate_url, price_original, price_sale,
            commission_rate, reason, cta_label, featured, display_order, status,
            created_by
        )
        VALUES
            ('b0000000-0000-4000-8000-000000000001',
             '11111111-1111-4111-8111-111111111111',
             'a1111111-1111-4111-8111-111111111111',
             'Gói khăn ướt kháng khuẩn du lịch 10 tờ',
             'khan-uot-du-lich-10-to',
             'Gói nhỏ bỏ túi, ướt mát và dịu nhẹ, dùng ngay khi cần.',
             'Gói khăn ướt 10 tờ thiết kế nhỏ gọn, dễ mang theo trong túi áo hoặc balo. Chất liệu mềm mại, thấm hút tốt và dịu nhẹ cho da tay, phù hợp để làm sạch nhanh sau khi dùng WC công cộng hoặc trên hành trình di chuyển.',
             NULL, 'https://shopee.vn/', 25000, 15000, 8.00,
             'Gọn trong túi áo, xử lý nhanh sau khi dùng WC công cộng.',
             'Xem ưu đãi', true, 1, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000002',
             '11111111-1111-4111-8111-111111111111',
             'a2222222-2222-4222-8222-222222222222',
             'Giấy lót bồn cầu dùng một lần (hộp 20 tờ)',
             'giay-lot-bon-cau-20-to',
             'Lớp lót mỏng, thấm nước, giúp bồn cầu công cộng sạch hơn.',
             'Hộp 20 tờ giấy lót bồn cầu dùng một lần, lớp lót mỏng nhẹ dễ gấp gọn trong túi. Bề mặt thấm nước giúp hạn chế tiếp xúc trực tiếp khi dùng WC công cộng, dễ lấy và bỏ đi sau khi sử dụng.',
             NULL, 'https://tiki.vn/', 35000, 24000, 7.50,
             'Một lớp lót sạch giúp bạn yên tâm hơn ở WC công cộng.',
             'Xem ưu đãi', true, 2, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000003',
             '11111111-1111-4111-8111-111111111111',
             'a4444444-4444-4444-8444-444444444444',
             'Gel rửa tay khô du lịch 60ml',
             'gel-rua-tay-kho-60ml',
             'Chai 60ml bỏ túi, làm sạch tay nhanh mà không cần nước.',
             'Gel rửa tay khô dạng chai 60ml tiện lợi, nắp lật đóng mở nhanh và không bị tràn khi để trong túi. Dùng khi không có xà phòng hoặc sau khi chạm tay nắm cửa, vòi nước nơi công cộng.',
             NULL, 'https://nhathuoclongchau.com.vn/', 30000, 19000, 10.00,
             'Làm sạch tay nhanh sau khi chạm tay nắm cửa, vòi nước nơi công cộng.',
             'Xem ưu đãi', true, 3, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000004',
             '11111111-1111-4111-8111-111111111111',
             'a1111111-1111-4111-8111-111111111111',
             'Xịt khử mùi nhỏ gọn 30ml',
             'xit-khu-mui-nho-gon-30ml',
             'Chai xịt 30ml nhẹ tênh, giúp không gian WC dễ chịu hơn.',
             'Chai xịt khử mùi 30ml với vòi phun sương mịn, dễ mang theo trong túi nhỏ. Xịt nhẹ một lần giúp hạn chế mùi khó chịu khi dùng WC công cộng hoặc sau khi di chuyển.',
             NULL, 'https://shopee.vn/', 45000, 29000, 9.00,
             'Xịt nhẹ giúp không gian WC công cộng dễ chịu hơn cho người tiếp theo.',
             'Xem ưu đãi', false, 4, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000005',
             '11111111-1111-4111-8111-111111111111',
             'a1111111-1111-4111-8111-111111111111',
             'Túi chống nước đựng đồ vệ sinh cá nhân',
             'tui-chong-nuoc-do-ve-sinh',
             'Túi vải chống nước, gom đồ vệ sinh cá nhân gọn gàng.',
             'Túi chống nước kích thước vừa lòng bàn tay, có khóa kéo và ngăn chia nhỏ. Đựng khăn giấy, khăn ướt, gel rửa tay và đồ vệ sinh cá nhân, giúp balo luôn ngăn nắp khi đi chơi hoặc du lịch.',
             NULL, 'https://shopee.vn/', 89000, 55000, 12.00,
             'Gom khăn giấy, khăn ướt và gel rửa tay vào một túi chống nước gọn gàng.',
             'Xem ưu đãi', false, 5, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000006',
             '22222222-2222-4222-8222-222222222222',
             'a3333333-3333-4333-8333-333333333333',
             'Set 3 chai silicon du lịch 60ml',
             'set-3-chai-silicon-du-lich',
             'Bộ 3 chai silicon 60ml, chiết đồ dùng cá nhân gọn nhẹ.',
             'Set 3 chai silicon mềm dẻo dung tích 60ml, nắp vặn kín giúp không rò rỉ khi mang theo. Phù hợp chiết sữa tắm, dầu gội và nước hoa hồng cho chuyến đi 2 ngày.',
             NULL, 'https://www.lazada.vn/', 79000, 49000, 11.00,
             'Chiết sữa tắm, dầu gội gọn nhẹ cho chuyến đi 2 ngày.',
             'Xem ưu đãi', false, 1, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000007',
             '22222222-2222-4222-8222-222222222222',
             'a2222222-2222-4222-8222-222222222222',
             'Khăn microfiber siêu thấm nước',
             'khan-microfiber-sieu-tham-nuoc',
             'Khăn microfiber mềm mịn, thấm nước nhanh và mau khô.',
             'Khăn microfiber gọn nhẹ, bề mặt mềm mịn và có khả năng thấm hút tốt. Khô nhanh sau khi giặt, phù hợp mang theo chuyến đi ngắn hoặc dùng khi tắm ngoài trời.',
             NULL, 'https://tiki.vn/', 65000, 42000, 8.50,
             'Khô nhanh, gọn nhẹ, phù hợp cho chuyến đi ngắn hoặc tắm ngoài trời.',
             'Xem ưu đãi', true, 2, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000008',
             '22222222-2222-4222-8222-222222222222',
             'a1111111-1111-4111-8111-111111111111',
             'Bộ bịt mắt ngủ và nút tai chống ồn',
             'bo-bit-mat-ngu-nut-tai',
             'Bịt mắt êm ái kèm nút tai, ngủ trọn giấc trên mọi hành trình.',
             'Bộ sản phẩm gồm bịt mắt ngủ được may đệm mềm và một đôi nút tai chống ồn trong hộp nhỏ. Giúp hạn chế ánh sáng và tiếng ồn khi nghỉ trên xe khách, tàu hỏa hoặc phòng nghỉ.',
             NULL, 'https://shopee.vn/', 59000, 35000, 10.00,
             'Ngủ trọn giấc trên xe khách hay phòng nghỉ để chuyến đi thêm khỏe.',
             'Xem ưu đãi', false, 3, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000009',
             '33333333-3333-4333-8333-333333333333',
             'a5555555-5555-4555-8555-555555555555',
             'Giá đỡ điện thoại chống rung cho xe máy',
             'gia-do-dien-thoai-chong-rung',
             'Kẹp chắc tay, giảm rung để xem bản đồ khi chạy xe máy.',
             'Giá đỡ điện thoại gắn ghi đông xe máy với kẹp khóa chắc chắn và đệm chống rung. Giúp cố định điện thoại khi mở bản đồ tìm WC gần nhất trên cung đường di chuyển.',
             NULL, 'https://www.thegioididong.com/', 169000, 119000, 6.00,
             'Giữ điện thoại chắc chắn khi chạy xe máy để xem bản đồ đến WC gần nhất.',
             'Xem ưu đãi', true, 1, 'ACTIVE', 'seed'),
            ('b0000000-0000-4000-8000-000000000010',
             '33333333-3333-4333-8333-333333333333',
             'a1111111-1111-4111-8111-111111111111',
             'Áo mưa 2 chiều gấp gọn',
             'ao-mua-2-chieu-gap-gon',
             'Áo mưa gấp gọn bỏ cốp xe, che mưa bất chợt trên đường.',
             'Áo mưa 2 chiều chất liệu nhẹ, có thể gấp gọn trong túi nhỏ để cất trong cốp xe. Thiết kế rộng rãi giúp che mưa nhanh khi đang di chuyển bằng xe máy.',
             NULL, 'https://shopee.vn/', 95000, 59000, 9.50,
             'Gấp gọn bỏ cốp xe, che mưa bất chợt trên cung đường xe máy.',
             'Xem ưu đãi', false, 2, 'ACTIVE', 'seed')
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS affiliate_events")
    op.execute("DROP TABLE IF EXISTS affiliate_products")
    op.execute("DROP TABLE IF EXISTS affiliate_providers")
    op.execute("DROP TABLE IF EXISTS affiliate_categories")
