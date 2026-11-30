'use strict';

const { slugify, resolveColorHex, buildSku } = require('./models');

const CATEGORIES = [
  { name: 'Áo thun', description: 'Áo phông, polo và hoodie phom dáng hiện đại cho ngày thường.' },
  { name: 'Sơ mi', description: 'Sơ mi Oxford, poplin và lụa pha thanh lịch.' },
  { name: 'Áo len', description: 'Áo len dệt kim, cardigan mềm mại giữ ấm nhẹ nhàng.' },
  { name: 'Áo khoác', description: 'Blazer, trench coat và bomber tối giản.' },
  { name: 'Quần Âu', description: 'Quần tây ống đứng, ống suông chuẩn mực công sở.' },
  { name: 'Quần Jean', description: 'Denim wash tự nhiên, phom straight bền dáng.' },
  { name: 'Váy', description: 'Đầm midi và chân váy xếp ly tôn dáng.' },
  { name: 'Phụ Kiện', description: 'Khăn choàng và túi xách hoàn thiện tổng thể trang phục.' },
];

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL'];

const CATALOG = [
  {
    code: 'ATL-AL01',
    name: 'Áo Len Cổ Lọ Merino Mộc',
    category: 'Áo len',
    price: 590000,
    material: '80% Len Merino, 20% Cotton hữu cơ',
    description: 'Áo len dệt mịn giữ nhiệt tốt, phom suông vừa vặn dễ phối dưới blazer hoặc áo khoác dáng dài.',
    images: [
      'https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=1000&q=80',
      'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80',
    ],
    colors: ['Be', 'Trắng', 'Đen'],
  },
  {
    code: 'ATL-AL02',
    name: 'Cardigan Dệt Kim Khuy Sừng',
    category: 'Áo len',
    price: 680000,
    material: '100% Cotton chải kỹ dệt kim',
    description: 'Cardigan cổ chữ V đính khuy vân sừng tinh tế, chất dệt thoáng khí cho tiết trời giao mùa.',
    images: ['https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=1000&q=80'],
    colors: ['Đen', 'Trắng', 'Be'],
  },
  {
    code: 'ATL-AT01',
    name: 'Áo Hoodie Heavyweight Essential',
    category: 'Áo thun',
    price: 650000,
    material: '100% French Terry Cotton 420gsm',
    description: 'Hoodie định lượng dày đứng phom, mũ hai lớp không dây rút theo tinh thần tối giản.',
    images: ['https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80'],
    colors: ['Đen', 'Xám', 'Xanh'],
  },
  {
    code: 'ATL-AT02',
    name: 'Áo Thun Rib Cổ Vuông Tôn Dáng',
    category: 'Áo thun',
    price: 360000,
    material: '95% Cotton Supima, 5% Spandex',
    description: 'Áo thun dệt gân co giãn 4 chiều, đường cắt cổ vuông thanh thoát và giữ phom sau nhiều lần giặt.',
    images: ['https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=1000&q=80'],
    colors: ['Trắng', 'Đen', 'Đỏ'],
  },
  {
    code: 'ATL-AK01',
    name: 'Blazer Hai Hàng Khuy Tailored',
    category: 'Áo khoác',
    price: 1290000,
    material: '68% Polyester tái chế, 29% Viscose, 3% Elastane',
    description: 'Blazer dựng vai mềm chuẩn tailoring đương đại, lớp lót lụa nhân tạo thoáng nhẹ.',
    images: ['https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=1000&q=80'],
    colors: ['Đen', 'Be', 'Xanh navy'],
  },
  {
    code: 'ATL-AK02',
    name: 'Áo Khoác Dạ Dáng Dài Belted Coat',
    category: 'Áo khoác',
    price: 1650000,
    material: '70% Wool pha, 30% Polyamide',
    description: 'Áo khoác dạ khâu tay tỉ mỉ kèm đai thắt eo rời, tạo đường nét sang trọng và vượt thời gian.',
    images: ['https://images.unsplash.com/photo-1548126032-079a0fb0099d?w=1000&q=80'],
    colors: ['Be', 'Đen', 'Nâu'],
  },
  {
    code: 'ATL-AK03',
    name: 'Áo Khoác Bomber Kháng Nước Nhẹ',
    category: 'Áo khoác',
    price: 890000,
    material: '100% Nylon dệt mật độ cao phủ chống thấm nhẹ',
    description: 'Bomber khóa kéo kim loại hai chiều, bo gấu gọn gàng năng động cho di chuyển đô thị.',
    images: ['https://images.unsplash.com/photo-1551028719-00167b16eac5?w=1000&q=80'],
    colors: ['Đen', 'Rêu', 'Be'],
  },
  {
    code: 'ATL-SM01',
    name: 'Sơ Mi Oxford Relaxed Fit',
    category: 'Sơ mi',
    price: 540000,
    material: '100% Organic Cotton Oxford',
    description: 'Sơ mi dệt Oxford bề mặt đanh mịn, cổ cài khuy kinh điển mặc đẹp cả khi sơ vin hoặc khoác ngoài.',
    images: ['https://images.unsplash.com/photo-1603252109303-2751441dd157?w=1000&q=80'],
    colors: ['Trắng', 'Xanh', 'Be'],
  },
  {
    code: 'ATL-QA01',
    name: 'Quần Âu Xếp Ly Ống Đứng',
    category: 'Quần Âu',
    price: 740000,
    material: 'Twill Viscose pha chống nhăn',
    description: 'Quần tây cạp cao ly đơn rũ thẳng tự nhiên, tôn chiều cao và thoải mái suốt ngày làm việc.',
    images: ['https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=1000&q=80'],
    colors: ['Đen', 'Be', 'Xám'],
  },
  {
    code: 'ATL-QJ01',
    name: 'Quần Jean Selvedge Straight',
    category: 'Quần Jean',
    price: 790000,
    material: '100% Cotton Denim 13.5oz',
    description: 'Quần jean ống đứng cổ điển wash enzyme mềm, bền màu và lên phom cá nhân theo thời gian.',
    images: ['https://images.unsplash.com/photo-1542272604-787c3835535d?w=1000&q=80'],
    colors: ['Xanh', 'Đen'],
  },
  {
    code: 'ATL-VD01',
    name: 'Chân Váy Midi Xếp Ly Soleil',
    category: 'Váy',
    price: 690000,
    material: 'Satin mờ cao cấp',
    description: 'Chân váy midi dập ly rẽ quạt chuyển động uyển chuyển theo từng bước chân.',
    images: ['https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=1000&q=80'],
    colors: ['Đen', 'Be', 'Kem'],
  },
  {
    code: 'ATL-VD02',
    name: 'Đầm Midi Chiết Eo Thanh Lịch',
    category: 'Váy',
    price: 920000,
    material: 'Linen pha Tencel thoáng mát',
    description: 'Đầm midi cổ thuyền tay lỡ tinh giản, phù hợp cả gặp gỡ đối tác lẫn dạo phố cuối tuần.',
    images: ['https://images.unsplash.com/photo-1539008835657-9e8e9680c956?w=1000&q=80'],
    colors: ['Đỏ', 'Đen', 'Trắng'],
  },
  {
    code: 'ATL-PK01',
    name: 'Khăn Choàng Len Dệt Gân Bản Rộng',
    category: 'Phụ Kiện',
    price: 420000,
    material: 'Len Lambswool mềm không dặm ngứa',
    description: 'Khăn choàng bản rộng dệt gân tối giản, điểm nhấn ấm áp cho ngày lạnh.',
    images: ['https://images.unsplash.com/photo-1601924994987-69e26d50dc26?w=1000&q=80'],
    sizes: ['OS'],
    colors: ['Be', 'Đen', 'Đỏ'],
  },
  {
    code: 'ATL-PK02',
    name: 'Túi Tote Canvas Phối Da Atelier',
    category: 'Phụ Kiện',
    price: 480000,
    material: 'Canvas 16oz kháng nước, quai da vi sợi',
    description: 'Túi tote đựng vừa laptop 15 inch với ngăn khóa kéo bảo mật bên trong.',
    images: ['https://images.unsplash.com/photo-1544816155-12df9643f363?w=1000&q=80'],
    sizes: ['OS'],
    colors: ['Trắng', 'Đen', 'Nâu'],
  },
];

const SEED_CATEGORIES = CATEGORIES.map((c) => ({ ...c, slug: slugify(c.name) }));

const SEED_PRODUCTS = CATALOG.map((item) => {
  const sizes = item.sizes || DEFAULT_SIZES;
  const variants = sizes.flatMap((size) =>
    item.colors.map((color) => ({
      sku: buildSku(item.code, size, color),
      size,
      color,
      colorHex: resolveColorHex(color),
    })),
  );
  return {
    code: item.code,
    name: item.name,
    slug: `${slugify(item.name)}-${item.code.toLowerCase()}`,
    category: item.category,
    price: item.price,
    description: item.description,
    material: item.material,
    image: item.images[0],
    images: item.images,
    variants,
    active: true,
  };
});

module.exports = { SEED_CATEGORIES, SEED_PRODUCTS };
