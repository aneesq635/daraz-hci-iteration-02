require('dotenv/config');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const Product = require('./models/Product');
const Voucher = require('./models/Voucher');
const Order = require('./models/Order');

const PRODUCTS = [
  {
    name: 'Fast charger 20W',
    slug: 'fast-charger',
    category: 'Gadgets',
    brand: 'Baseus',
    price: 950,
    originalPrice: 1250,
    rating: 4.5,
    reviewCount: 540,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['Standard'],
    colors: ['White', 'Black'],
    image: '/images/fast-charger.svg',
    altText: 'Compact white 20W USB-C fast wall charger adapter with metallic prongs',
    description: 'Compact 20W USB-C PD fast charger with built-in surge protection for phones and earbuds.'
  },
  {
    name: 'Leather wallet',
    slug: 'leather-wallet',
    category: 'Accessories',
    brand: 'Jafferjees',
    price: 700,
    originalPrice: 950,
    rating: 4.5,
    reviewCount: 480,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['Standard'],
    colors: ['Brown', 'Black'],
    image: '/images/leather-wallet.svg',
    altText: 'Slim stitched brown bifold leather wallet with card slots',
    description: 'Slim everyday bifold wallet crafted with soft-grain leather and six stitched card pockets.'
  },
  {
    name: 'Phone cover',
    slug: 'phone-cover',
    category: 'Mobiles',
    brand: 'Spigen',
    price: 400,
    originalPrice: 550,
    rating: 4.5,
    reviewCount: 430,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['iPhone 15', 'Samsung A54', 'Redmi Note 13'],
    colors: ['Matte Black', 'Navy Blue', 'Clear'],
    image: '/images/phone-cover.svg',
    altText: 'Shockproof matte protective smartphone cover with raised camera lip',
    description: 'Slim shock-absorbing TPU phone cover with raised bezel protection and textured side grip.'
  },
  {
    name: 'Wrist watch',
    slug: 'wrist-watch',
    category: 'Accessories',
    brand: 'Casio',
    price: 1800,
    originalPrice: 2200,
    rating: 4.7,
    reviewCount: 390,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['40mm', '42mm'],
    colors: ['Silver', 'Black'],
    image: '/images/wrist-watch.svg',
    altText: 'Classic minimalist analog wrist watch with brushed silver strap and clean dial',
    description: 'Water-resistant classic analog timepiece with stainless steel clasp and crisp date window.'
  },
  {
    name: 'Car charger',
    slug: 'car-charger',
    category: 'Gadgets',
    brand: 'Anker',
    price: 650,
    originalPrice: 850,
    rating: 4.5,
    reviewCount: 310,
    isDeal: false,
    deliveryFee: 150,
    sizes: ['Dual USB'],
    colors: ['Black'],
    image: '/images/car-charger.svg',
    altText: 'Matte black dual-port USB car charger adapter with LED power ring',
    description: 'Flush-fit dual-port 24W car charger designed for fast commuting top-ups.'
  },
  {
    name: 'Wireless charger',
    slug: 'wireless-charger',
    category: 'Gadgets',
    brand: 'Baseus',
    price: 990,
    originalPrice: 1350,
    rating: 4.5,
    reviewCount: 285,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['15W Pad'],
    colors: ['Black', 'White'],
    image: '/images/wireless-charger.svg',
    altText: 'Ultra-thin round Qi wireless charging pad with subtle status indicator',
    description: 'Qi-certified 15W ultra-thin charging pad with anti-slip silicone base and USB-C input.'
  },
  {
    name: 'Charging cable',
    slug: 'charging-cable',
    category: 'Mobiles',
    brand: 'Anker',
    price: 350,
    originalPrice: 480,
    rating: 4.5,
    reviewCount: 260,
    isDeal: false,
    deliveryFee: 150,
    sizes: ['1m USB-C', '2m USB-C'],
    colors: ['Black', 'Red'],
    image: '/images/charging-cable.svg',
    altText: 'Braided nylon USB-C fast charging cable coiled neatly',
    description: 'Tangle-free double-braided USB-C cable rated for 60W fast charger delivery and reinforced strain relief.'
  },
  {
    name: 'T-shirt (Black)',
    slug: 'tshirt-black',
    category: 'Fashion',
    brand: 'Outfitters',
    price: 800,
    originalPrice: 1100,
    rating: 4.6,
    reviewCount: 345,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['Black', 'Navy', 'White'],
    image: '/images/tshirt-black.svg',
    altText: 'Solid black crew-neck combed cotton t-shirt with relaxed university fit',
    description: 'Breathable 100% combed cotton crew-neck tee tailored for everyday campus comfort.'
  },
  {
    name: 'Sports Cap',
    slug: 'sports-cap',
    category: 'Fashion',
    brand: 'Outfitters',
    price: 550,
    originalPrice: 750,
    rating: 4.5,
    reviewCount: 220,
    isDeal: true,
    deliveryFee: 150,
    sizes: ['Free Size'],
    colors: ['Black', 'Grey'],
    image: '/images/sports-cap.svg',
    altText: 'Structured black athletic baseball cap with curved visor',
    description: 'Lightweight breathable six-panel sports cap with adjustable strap and moisture-wicking band.'
  },
  {
    name: 'Cotton Polo T-shirt',
    slug: 'polo-tshirt',
    category: 'Fashion',
    brand: 'Breakout',
    price: 950,
    originalPrice: 1290,
    rating: 4.3,
    reviewCount: 175,
    isDeal: false,
    deliveryFee: 150,
    sizes: ['S', 'M', 'L'],
    colors: ['Olive', 'White', 'Black'],
    image: '/images/polo-tshirt.svg',
    altText: 'Classic olive pique cotton polo t-shirt with two-button placket',
    description: 'Soft cotton pique polo shirt with ribbed collar and clean everyday cut.'
  },
  {
    name: 'Stainless Steel Ring',
    slug: 'steel-ring',
    category: 'Accessories',
    brand: 'Local Craft',
    price: 450,
    originalPrice: 600,
    rating: 4.4,
    reviewCount: 150,
    isDeal: false,
    deliveryFee: 150,
    sizes: ['Size 8', 'Size 9', 'Size 10'],
    colors: ['Silver', 'Matte Black'],
    image: '/images/steel-ring.svg',
    altText: 'Minimalist brushed stainless steel band ring with beveled edges',
    description: 'Tarnish-resistant 316L stainless steel band ring with smooth comfort-fit interior.'
  },
  {
    name: 'Bluetooth Earbuds',
    slug: 'earbuds',
    category: 'Mobiles',
    brand: 'Audionic',
    price: 2400,
    originalPrice: 3000,
    rating: 4.8,
    reviewCount: 330,
    isDeal: true,
    deliveryFee: 0,
    sizes: ['Standard'],
    colors: ['Black', 'White'],
    image: '/images/earbuds.svg',
    altText: 'True wireless Bluetooth earbuds resting inside an open matte charging case',
    description: 'True wireless stereo earbuds with 24-hour charging case, ENC calls, and free delivery.'
  }
];

const VOUCHERS = [
  {
    code: 'WELCOME100',
    discountType: 'flat',
    value: 100,
    minSpend: 500,
    maxDiscount: null,
    description: 'Rs 100 off on orders above Rs 500',
    active: true
  },
  {
    code: 'SAVE10',
    discountType: 'percent',
    value: 10,
    minSpend: 400,
    maxDiscount: 300,
    description: 'Student 10% saved voucher (up to Rs 300 off)',
    active: true
  },
  {
    code: 'STUDENT15',
    discountType: 'percent',
    value: 15,
    minSpend: 1000,
    maxDiscount: 500,
    description: '15% off on orders above Rs 1,000',
    active: true
  }
];

const PERSONAS = [
  {
    name: 'Ali Naseem',
    email: 'ali@numls.edu.pk',
    phone: '0301-4567890',
    addresses: [
      {
        label: 'Home',
        recipientName: 'Ali Naseem',
        street: 'House 12, Street 5',
        city: 'Islamabad',
        phone: '0301-4567890',
        isDefault: true
      }
    ]
  },
  {
    name: 'Raaid Malik',
    email: 'raaid@numls.edu.pk',
    phone: '0312-9876543',
    addresses: [
      {
        label: 'Hostel',
        recipientName: 'Raaid Malik',
        street: 'Room 204, Boys Hostel B, NUML',
        city: 'Islamabad',
        phone: '0312-9876543',
        isDefault: true
      }
    ]
  },
  {
    name: 'Faiz Jaffery',
    email: 'faiz@numls.edu.pk',
    phone: '0333-1122334',
    addresses: [
      {
        label: 'Old Hostel',
        recipientName: 'Faiz Jaffery',
        street: 'Room 108, Old Hostel Block A',
        city: 'Islamabad',
        phone: '0333-1122334',
        isDefault: false
      },
      {
        label: 'New Hostel',
        recipientName: 'Faiz Jaffery',
        street: 'Room 315, New Hostel Block C',
        city: 'Islamabad',
        phone: '0333-1122334',
        isDefault: true
      }
    ]
  }
];

async function seed() {
  await connectDB();

  for (const item of PRODUCTS) {
    await Product.findOneAndUpdate({ slug: item.slug }, item, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    });
  }

  for (const voucher of VOUCHERS) {
    await Voucher.findOneAndUpdate({ code: voucher.code }, voucher, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    });
  }

  const passwordHash = await bcrypt.hash('password123', 10);
  let aliUser = null;

  for (const persona of PERSONAS) {
    const existing = await User.findOne({ email: persona.email });
    if (!existing) {
      const created = await User.create({
        ...persona,
        passwordHash
      });
      if (persona.email === 'ali@numls.edu.pk') aliUser = created;
    } else if (persona.email === 'ali@numls.edu.pk') {
      aliUser = existing;
    }
  }

  if (aliUser) {
    const existingOrders = await Order.countDocuments({ userId: aliUser._id });
    if (existingOrders === 0) {
      const watch = await Product.findOne({ slug: 'wrist-watch' }).lean();
      if (watch) {
        const now = Date.now();
        await Order.create({
          orderNumber: 'DRZ-2026-1042',
          userId: aliUser._id,
          items: [
            {
              productId: watch._id,
              name: watch.name,
              image: watch.image,
              price: watch.price,
              size: '40mm',
              color: 'Silver',
              qty: 1
            }
          ],
          deliveryAddress: {
            recipientName: 'Ali Naseem',
            street: 'House 12, Street 5',
            city: 'Islamabad',
            phone: '0301-4567890'
          },
          paymentMethod: 'Cash on Delivery',
          subtotal: 1800,
          deliveryFee: 150,
          voucherCode: 'WELCOME100',
          discount: 100,
          total: 1850,
          status: 'Out for Delivery',
          cancelDeadline: new Date(now - 60 * 60 * 1000),
          expectedDelivery: new Date(now + 1 * 24 * 60 * 60 * 1000)
        });
      }
    }
  }

  console.log('Seeded 12 products, 3 vouchers, 3 student personas, and sample order.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
