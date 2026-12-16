(function (global) {
  const VN = (global.VNCountdown = global.VNCountdown || {});
  const { convertLunar2Solar, convertSolar2Lunar, getCanChiYear } = VN.lunar;

/**
 * Vietnamese Holidays & Cultural Festivals Database
 * Each holiday includes custom theme palette, particle preset, badge, and cultural note.
 */
const HOLIDAY_DEFINITIONS = [
  {
    id: 'tet-nguyen-dan',
    name: 'Tết Nguyên Đán',
    shortName: 'Tết Cổ Truyền',
    type: 'lunar',
    day: 1,
    month: 1,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '🧧',
    tagline: 'Xuân sum vầy • An khang thịnh vượng',
    description:
      'Khoảnh khắc thiêng liêng chuyển giao năm cũ sang năm mới Âm lịch — dịp đoàn viên bên gia đình, bánh chưng xanh và sắc mai đào rực rỡ.',
    wish: 'Chúc Mừng Năm Mới — Vạn Sự Như Ý, Tấn Tài Tấn Lộc!',
    particleMode: 'tet',
    theme: {
      accent: '#ffb703',
      accent2: '#ff4d6d',
      glow: 'rgba(255, 183, 3, 0.38)',
      bg1: '#1a0408',
      bg2: '#350811',
      bg3: '#260b1b',
      digitColor: '#ffe082',
      digitGrad: 'linear-gradient(180deg, #fff8dc 0%, #ffd166 55%, #f77f00 100%)',
    },
  },
  {
    id: 'tet-duong-lich',
    name: 'Tết Dương Lịch',
    shortName: 'Năm Mới',
    type: 'solar',
    day: 1,
    month: 1,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '🎆',
    tagline: 'Chào năm mới • Khởi đầu rực rỡ',
    description:
      'Ngày đầu tiên của năm mới theo Dương lịch, khởi đầu cho một hành trình mới tràn đầy hy vọng, năng lượng và những mục tiêu mới.',
    wish: 'Happy New Year! Chúc một năm mới bình an & bứt phá!',
    particleMode: 'fireworks',
    theme: {
      accent: '#ffd166',
      accent2: '#64dfdf',
      glow: 'rgba(255, 209, 102, 0.36)',
      bg1: '#080b18',
      bg2: '#141936',
      bg3: '#1e1330',
      digitColor: '#ffe89e',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #ffe699 55%, #ffb703 100%)',
    },
  },
  {
    id: 'gio-to-hung-vuong',
    name: 'Giỗ Tổ Hùng Vương',
    shortName: 'Giỗ Tổ 10/3',
    type: 'lunar',
    day: 10,
    month: 3,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '🏛️',
    tagline: 'Uống nước nhớ nguồn • Linh thiêng Đất Tổ',
    description:
      '“Dù ai đi ngược về xuôi / Nhớ ngày Giỗ Tổ mùng mười tháng ba” — ngày toàn dân tưởng nhớ công đức dựng nước của các Vua Hùng.',
    wish: 'Thành kính hướng về cội nguồn dân tộc Việt Nam!',
    particleMode: 'gold-dust',
    theme: {
      accent: '#e9c46a',
      accent2: '#d4a373',
      glow: 'rgba(233, 196, 106, 0.34)',
      bg1: '#120e08',
      bg2: '#261d10',
      bg3: '#1b140d',
      digitColor: '#f3d98b',
      digitGrad: 'linear-gradient(180deg, #fff5d6 0%, #e9c46a 55%, #b58338 100%)',
    },
  },
  {
    id: 'giai-phong-mien-nam',
    name: 'Giải phóng miền Nam',
    shortName: '30 tháng 4',
    type: 'solar',
    day: 30,
    month: 4,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '🇻🇳',
    tagline: 'Non sông thu về một mối • Hòa bình & Tự hào',
    description:
      'Kỷ niệm ngày Giải phóng miền Nam, thống nhất đất nước 30/04/1975 — mốc son chói lọi trong lịch sử dân tộc Việt Nam.',
    wish: 'Tự hào Việt Nam — Hòa bình, Độc lập, Phát triển!',
    particleMode: 'stars',
    theme: {
      accent: '#ffd60a',
      accent2: '#ef233c',
      glow: 'rgba(239, 35, 60, 0.38)',
      bg1: '#180507',
      bg2: '#330a10',
      bg3: '#210c14',
      digitColor: '#ffe36e',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #ffd60a 55%, #ff8800 100%)',
    },
  },
  {
    id: 'quoc-te-lao-dong',
    name: 'Quốc tế Lao động',
    shortName: '1 tháng 5',
    type: 'solar',
    day: 1,
    month: 5,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '⚡',
    tagline: 'Tôn vinh giá trị lao động & sáng tạo',
    description:
      'Ngày hội lớn tôn vinh những người lao động trên toàn thế giới, tiếp nối kỳ nghỉ lễ 30/4 - 1/5 đầy sôi động tại Việt Nam.',
    wish: 'Chúc kỳ nghỉ lễ 30/4 - 1/5 thật nhiều niềm vui và năng lượng!',
    particleMode: 'fireworks',
    theme: {
      accent: '#4cc9f0',
      accent2: '#f72585',
      glow: 'rgba(76, 201, 240, 0.34)',
      bg1: '#091022',
      bg2: '#132042',
      bg3: '#1e1438',
      digitColor: '#a8ecff',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #90e0ef 55%, #4cc9f0 100%)',
    },
  },
  {
    id: 'quoc-khanh',
    name: 'Quốc khánh Việt Nam',
    shortName: 'Quốc khánh 2/9',
    type: 'solar',
    day: 2,
    month: 9,
    isOfficial: true,
    category: 'Nghỉ lễ chính thức',
    emoji: '⭐',
    tagline: 'Độc lập • Tự do • Hạnh phúc',
    description:
      'Kỷ niệm ngày Chủ tịch Hồ Chí Minh đọc Tuyên ngôn Độc lập tại Quảng trường Ba Đình (02/09/1945), khai sinh nước Việt Nam Dân chủ Cộng hòa.',
    wish: 'Chào mừng Quốc khánh 2/9 — Tự hào Tổ quốc Việt Nam!',
    particleMode: 'stars',
    theme: {
      accent: '#ffcf00',
      accent2: '#ff3b30',
      glow: 'rgba(255, 207, 0, 0.36)',
      bg1: '#1a0404',
      bg2: '#3b0909',
      bg3: '#26080d',
      digitColor: '#ffe66d',
      digitGrad: 'linear-gradient(180deg, #fff9d6 0%, #ffd60a 55%, #ff9500 100%)',
    },
  },
  {
    id: 'giang-sinh',
    name: 'Lễ Giáng Sinh',
    shortName: 'Noel 25/12',
    type: 'solar',
    day: 25,
    month: 12,
    isOfficial: false,
    category: 'Ngày lễ phổ biến',
    emoji: '🎄',
    tagline: 'An lành • Ấm áp mùa đông',
    description:
      'Mùa lễ hội cuối năm rực rỡ ánh đèn, cây thông Noel và những lời chúc ấm áp bên người thân, bạn bè.',
    wish: 'Merry Christmas! Giáng sinh an lành và tràn ngập yêu thương!',
    particleMode: 'snow',
    theme: {
      accent: '#7bf1a8',
      accent2: '#ff5c8a',
      glow: 'rgba(123, 241, 168, 0.32)',
      bg1: '#071412',
      bg2: '#0f2923',
      bg3: '#1e101c',
      digitColor: '#b7f7d0',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #b7f7d0 55%, #52b788 100%)',
    },
  },
  {
    id: 'ong-cong-ong-tao',
    name: 'Ông Công Ông Táo',
    shortName: '23 tháng Chạp',
    type: 'lunar',
    day: 23,
    month: 12,
    isOfficial: false,
    category: 'Lễ truyền thống',
    emoji: '🐟',
    tagline: 'Tiễn Táo Quân chầu trời • Chuẩn bị đón Tết',
    description:
      'Ngày 23 tháng Chạp Âm lịch — phong tục thả cá chép và dọn dẹp nhà cửa, mở đầu không khí rộn ràng chuẩn bị đón Tết Nguyên Đán.',
    wish: 'Gia đạo bình an, chuẩn bị đón một mùa xuân mới sung túc!',
    particleMode: 'lanterns',
    theme: {
      accent: '#ff9f1c',
      accent2: '#ffbf69',
      glow: 'rgba(255, 159, 28, 0.34)',
      bg1: '#170b06',
      bg2: '#2e160a',
      bg3: '#24130f',
      digitColor: '#ffd494',
      digitGrad: 'linear-gradient(180deg, #fff5e1 0%, #ffbf69 55%, #ff9f1c 100%)',
    },
  },
  {
    id: 'tet-nguyen-tieu',
    name: 'Tết Nguyên Tiêu',
    shortName: 'Rằm tháng Giêng',
    type: 'lunar',
    day: 15,
    month: 1,
    isOfficial: false,
    category: 'Lễ truyền thống',
    emoji: '🏮',
    tagline: 'Đêm rằm đầu năm • Trăng tròn viên mãn',
    description:
      '“Lễ Phật quanh năm không bằng Rằm tháng Giêng” — đêm trăng tròn đầu tiên của năm mới Âm lịch với ước nguyện bình an.',
    wish: 'Vạn sự viên mãn, tâm an trí sáng suốt cả năm!',
    particleMode: 'lanterns',
    theme: {
      accent: '#ffd166',
      accent2: '#f77f00',
      glow: 'rgba(255, 209, 102, 0.34)',
      bg1: '#140814',
      bg2: '#2b1026',
      bg3: '#24140d',
      digitColor: '#ffe08a',
      digitGrad: 'linear-gradient(180deg, #fff6db 0%, #ffd166 55%, #f77f00 100%)',
    },
  },
  {
    id: 'quoc-te-phu-nu',
    name: 'Quốc tế Phụ nữ',
    shortName: 'Ngày 8/3',
    type: 'solar',
    day: 8,
    month: 3,
    isOfficial: false,
    category: 'Ngày kỷ niệm',
    emoji: '💐',
    tagline: 'Tôn vinh một nửa yêu thương của thế giới',
    description:
      'Ngày 8/3 là dịp gửi gắm những bó hoa tươi thắm và lời tri ân sâu sắc tới mẹ, chị em và những người phụ nữ quanh ta.',
    wish: 'Chúc phái đẹp luôn rạng rỡ, hạnh phúc và tỏa sáng!',
    particleMode: 'petals',
    theme: {
      accent: '#ff85a1',
      accent2: '#fbb1bd',
      glow: 'rgba(255, 133, 161, 0.35)',
      bg1: '#190814',
      bg2: '#311026',
      bg3: '#210e2b',
      digitColor: '#ffc9d6',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #ffc2d1 55%, #ff7096 100%)',
    },
  },
  {
    id: 'tet-doan-ngo',
    name: 'Tết Đoan Ngọ',
    shortName: 'Mùng 5/5 ÂL',
    type: 'lunar',
    day: 5,
    month: 5,
    isOfficial: false,
    category: 'Lễ truyền thống',
    emoji: '🎋',
    tagline: 'Tết diệt sâu bọ • Sum họp giữa mùa hạ',
    description:
      'Ngày Tết giữa năm mang đậm nét văn hóa nông nghiệp Việt Nam với hương vị cơm rượu nếp, bánh ú tro và trái cây đầu mùa.',
    wish: 'Sức khỏe dồi dào, mùa màng bội thu, gia đình hạnh phúc!',
    particleMode: 'gold-dust',
    theme: {
      accent: '#80ed99',
      accent2: '#ffd166',
      glow: 'rgba(128, 237, 153, 0.3)',
      bg1: '#081711',
      bg2: '#112e21',
      bg3: '#182613',
      digitColor: '#bcf4cd',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #b8f2c8 55%, #57cc99 100%)',
    },
  },
  {
    id: 'le-vu-lan',
    name: 'Lễ Vu Lan',
    shortName: 'Rằm tháng 7',
    type: 'lunar',
    day: 15,
    month: 7,
    isOfficial: false,
    category: 'Lễ truyền thống',
    emoji: '🪷',
    tagline: 'Mùa báo hiếu • Trọn vẹn chữ Hiếu',
    description:
      'Nghi lễ cài hoa hồng lên ngực áo — dịp thiêng liêng để con cháu bày tỏ lòng hiếu thảo và tri ân đấng sinh thành.',
    wish: 'Nguyện cầu cha mẹ luôn mạnh khỏe, bình an bên con cháu!',
    particleMode: 'petals',
    theme: {
      accent: '#f4a261',
      accent2: '#e76f51',
      glow: 'rgba(244, 162, 97, 0.34)',
      bg1: '#170b14',
      bg2: '#2d1424',
      bg3: '#261414',
      digitColor: '#ffc896',
      digitGrad: 'linear-gradient(180deg, #fff5eb 0%, #f7b267 55%, #f4845f 100%)',
    },
  },
  {
    id: 'tet-trung-thu',
    name: 'Tết Trung Thu',
    shortName: 'Trung Thu',
    type: 'lunar',
    day: 15,
    month: 8,
    isOfficial: false,
    category: 'Lễ truyền thống',
    emoji: '🌕',
    tagline: 'Đêm hội trăng rằm • Phá cỗ trông trăng',
    description:
      'Tết đoàn viên với ánh trăng rằm tháng Tám sáng vằng vặc, đèn ông sao, múa lân rộn rã và hương vị bánh nướng bánh dẻo.',
    wish: 'Trung Thu sum vầy — Trăng tròn viên mãn, niềm vui ngập tràn!',
    particleMode: 'lanterns',
    theme: {
      accent: '#ffd166',
      accent2: '#7209b7',
      glow: 'rgba(255, 209, 102, 0.36)',
      bg1: '#070a1f',
      bg2: '#131942',
      bg3: '#21113b',
      digitColor: '#ffe184',
      digitGrad: 'linear-gradient(180deg, #fffbe6 0%, #ffd166 55%, #f77f00 100%)',
    },
  },
  {
    id: 'phu-nu-viet-nam',
    name: 'Phụ nữ Việt Nam',
    shortName: 'Ngày 20/10',
    type: 'solar',
    day: 20,
    month: 10,
    isOfficial: false,
    category: 'Ngày kỷ niệm',
    emoji: '🌷',
    tagline: 'Ngợi ca nét đẹp & bản lĩnh phụ nữ Việt',
    description:
      'Ngày kỷ niệm thành lập Hội Liên hiệp Phụ nữ Việt Nam — dịp tôn vinh những người bà, người mẹ, người vợ Việt Nam đảm đang, tài hoa.',
    wish: 'Chúc những người phụ nữ Việt Nam luôn vui khỏe và hạnh phúc!',
    particleMode: 'petals',
    theme: {
      accent: '#ff758f',
      accent2: '#ffb3c1',
      glow: 'rgba(255, 117, 143, 0.35)',
      bg1: '#1a0710',
      bg2: '#330e20',
      bg3: '#240f26',
      digitColor: '#ffc2cf',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #ffb3c1 55%, #ff4d6d 100%)',
    },
  },
  {
    id: 'nha-giao-viet-nam',
    name: 'Nhà giáo Việt Nam',
    shortName: 'Ngày 20/11',
    type: 'solar',
    day: 20,
    month: 11,
    isOfficial: false,
    category: 'Ngày kỷ niệm',
    emoji: '📚',
    tagline: 'Tôn sư trọng đạo • Tri ân người lái đò',
    description:
      'Ngày truyền thống tôn vinh các thầy cô giáo — những người miệt mài gieo mầm tri thức và chắp cánh cho bao thế hệ học trò.',
    wish: 'Tri ân quý thầy cô — Chúc thầy cô thật nhiều sức khỏe và nhiệt huyết!',
    particleMode: 'gold-dust',
    theme: {
      accent: '#64dfdf',
      accent2: '#ffd166',
      glow: 'rgba(100, 223, 223, 0.32)',
      bg1: '#07141f',
      bg2: '#0f273b',
      bg3: '#142038',
      digitColor: '#aef4ff',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #9bf6ff 55%, #48bfe3 100%)',
    },
  },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Resolve the next upcoming occurrence (or today if it is currently the holiday)
 * and the previous occurrence for cycle progress calculation.
 */
function resolveHolidayOccurrence(def, now = new Date()) {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (def.type === 'solar') {
    let targetYear = now.getFullYear();
    let targetDate = new Date(targetYear, def.month - 1, def.day, 0, 0, 0, 0);
    if (targetDate.getTime() < todayStart.getTime()) {
      targetYear += 1;
      targetDate = new Date(targetYear, def.month - 1, def.day, 0, 0, 0, 0);
    }
    const prevDate = new Date(targetYear - 1, def.month - 1, def.day, 0, 0, 0, 0);
    const [lDay, lMonth, lYear, lLeap] = convertSolar2Lunar(
      def.day,
      def.month,
      targetYear
    );
    const canChi = getCanChiYear(lYear);
    const isToday = targetDate.getTime() === todayStart.getTime();

    return {
      ...def,
      targetDate,
      prevDate,
      isToday,
      solarText: `${pad2(def.day)}/${pad2(def.month)}/${targetYear}`,
      lunarText: `${pad2(lDay)}/${pad2(lMonth)}${lLeap ? ' (Nhuận)' : ''} ÂL • ${canChi.name}`,
      yearLabel: def.id === 'tet-duong-lich' ? `${targetYear}` : `${targetYear}`,
    };
  }

  // Lunar holiday
  const [, , currentLunarYear] = convertSolar2Lunar(
    now.getDate(),
    now.getMonth() + 1,
    now.getFullYear()
  );

  let chosenLunarYear = currentLunarYear;
  let [sDay, sMonth, sYear] = convertLunar2Solar(def.day, def.month, chosenLunarYear, 0);
  let targetDate = new Date(sYear, sMonth - 1, sDay, 0, 0, 0, 0);

  if (targetDate.getTime() < todayStart.getTime()) {
    chosenLunarYear += 1;
    [sDay, sMonth, sYear] = convertLunar2Solar(def.day, def.month, chosenLunarYear, 0);
    targetDate = new Date(sYear, sMonth - 1, sDay, 0, 0, 0, 0);
  }

  const [pDay, pMonth, pYear] = convertLunar2Solar(def.day, def.month, chosenLunarYear - 1, 0);
  const prevDate = new Date(pYear, pMonth - 1, pDay, 0, 0, 0, 0);
  const canChi = getCanChiYear(chosenLunarYear);
  const isToday = targetDate.getTime() === todayStart.getTime();

  return {
    ...def,
    targetDate,
    prevDate,
    isToday,
    solarText: `${pad2(sDay)}/${pad2(sMonth)}/${sYear}`,
    lunarText: `${pad2(def.day)}/${pad2(def.month)} ÂL • Năm ${canChi.name} ${canChi.emoji}`,
    yearLabel: def.id === 'tet-nguyen-dan' ? `${canChi.name} ${sYear}` : `${sYear}`,
  };
}

function getSortedUpcomingHolidays(
  now = new Date(),
  filter = 'all',
  customRecords = [],
  groupFilterId = null
) {
  const builtin =
    filter === 'custom' || filter === 'group'
      ? []
      : HOLIDAY_DEFINITIONS.filter((h) => (filter === 'official' ? h.isOfficial : true)).map((def) =>
          resolveHolidayOccurrence(def, now)
        );

  const custom =
    filter === 'official'
      ? []
      : (customRecords || [])
          .filter((rec) => {
            if (filter === 'custom') return !rec.groupId;
            if (filter === 'group') {
              if (!rec.groupId) return false;
              if (groupFilterId !== null && rec.groupId !== groupFilterId) return false;
              return true;
            }
            return true;
          })
          .map((rec) => resolveCustomEvent(rec, now));

  const list = [...builtin, ...custom];

  list.sort((a, b) => {
    const aPast = a.isPast ? 1 : 0;
    const bPast = b.isPast ? 1 : 0;
    if (aPast !== bPast) return aPast - bPast;
    if (aPast === 1 && bPast === 1) {
      return b.targetDate.getTime() - a.targetDate.getTime();
    }
    return a.targetDate.getTime() - b.targetDate.getTime();
  });

  return list;
}

const CUSTOM_THEMES = {
  gold: {
    label: 'Vàng Hoàng Kim',
    particleMode: 'fireworks',
    theme: {
      accent: '#ffd166',
      accent2: '#f77f00',
      glow: 'rgba(255, 209, 102, 0.36)',
      bg1: '#120d06',
      bg2: '#2b1d0b',
      bg3: '#21130e',
      digitColor: '#ffe28a',
      digitGrad: 'linear-gradient(180deg, #fff8dc 0%, #ffd166 55%, #f77f00 100%)',
    },
  },
  rose: {
    label: 'Hồng Đào Rạng Rỡ',
    particleMode: 'petals',
    theme: {
      accent: '#ff758f',
      accent2: '#ffb3c1',
      glow: 'rgba(255, 117, 143, 0.38)',
      bg1: '#1a0710',
      bg2: '#330e20',
      bg3: '#240f26',
      digitColor: '#ffc2cf',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #ffb3c1 55%, #ff4d6d 100%)',
    },
  },
  cyan: {
    label: 'Xanh Ngọc Hiện Đại',
    particleMode: 'stars',
    theme: {
      accent: '#64dfdf',
      accent2: '#4cc9f0',
      glow: 'rgba(100, 223, 223, 0.34)',
      bg1: '#07141f',
      bg2: '#0f273b',
      bg3: '#142038',
      digitColor: '#aef4ff',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #9bf6ff 55%, #48bfe3 100%)',
    },
  },
  violet: {
    label: 'Tím Huyền Bí',
    particleMode: 'lanterns',
    theme: {
      accent: '#c77dff',
      accent2: '#ffd166',
      glow: 'rgba(199, 125, 255, 0.36)',
      bg1: '#0e071c',
      bg2: '#21103d',
      bg3: '#2c1238',
      digitColor: '#ead1ff',
      digitGrad: 'linear-gradient(180deg, #ffffff 0%, #e0aaff 55%, #9d4edd 100%)',
    },
  },
  crimson: {
    label: 'Đỏ Lễ Hội',
    particleMode: 'tet',
    theme: {
      accent: '#ffb703',
      accent2: '#ff4d6d',
      glow: 'rgba(255, 77, 109, 0.38)',
      bg1: '#1a0408',
      bg2: '#350811',
      bg3: '#260b1b',
      digitColor: '#ffe082',
      digitGrad: 'linear-gradient(180deg, #fff8dc 0%, #ffd166 55%, #f77f00 100%)',
    },
  },
};

function resolveCustomEvent(record, now = new Date()) {
  const targetDate = new Date(record.targetTimestamp);
  const preset = CUSTOM_THEMES[record.themeKey] || CUSTOM_THEMES.gold;
  const createdMs = record.createdAt || targetDate.getTime() - 30 * 86400000;
  const prevDate = new Date(
    Math.min(createdMs, targetDate.getTime() - 86400000)
  );

  const [lDay, lMonth, lYear, lLeap] = convertSolar2Lunar(
    targetDate.getDate(),
    targetDate.getMonth() + 1,
    targetDate.getFullYear()
  );
  const canChi = getCanChiYear(lYear);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetDayStart = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  ).getTime();

  const isToday = targetDayStart === todayStart && targetDate.getTime() >= now.getTime() - 86400000;
  const isPast = targetDate.getTime() < now.getTime() && !isToday;

  const timeStr = `${pad2(targetDate.getHours())}:${pad2(targetDate.getMinutes())}`;

  const isGroup = Boolean(record.groupId);
  const category = isGroup
    ? `Nhóm: ${record.groupName || 'Chung'}`
    : record.dbId
    ? 'Cá nhân (Đã đồng bộ)'
    : 'Sự kiện của bạn';

  const description = record.tagline
    ? record.tagline
    : isGroup
    ? `Sự kiện trong nhóm "${record.groupName}" do @${record.authorName || 'thành viên'} thêm.`
    : record.dbId
    ? 'Sự kiện cá nhân được đồng bộ trên Supabase — đăng nhập trên mọi thiết bị đều thấy.'
    : 'Sự kiện lưu tạm trên thiết bị này (IndexedDB). Đăng nhập để đồng bộ lên mọi thiết bị.';

  return {
    id: record.id,
    dbId: record.dbId || null,
    isCloud: Boolean(record.dbId),
    groupId: record.groupId || null,
    groupName: record.groupName || null,
    authorName: record.authorName || null,
    canDelete: record.canDelete !== undefined ? Boolean(record.canDelete) : true,
    name: record.name,
    shortName: record.name,
    type: 'custom',
    isCustom: true,
    isOfficial: false,
    isToday,
    isPast,
    category,
    emoji: record.emoji || '🎉',
    tagline:
      record.tagline ||
      (isGroup
        ? `Nhóm ${record.groupName} • Thêm bởi @${record.authorName || 'thành viên'}`
        : 'Ngày đặc biệt của riêng bạn • Đếm ngược từng giây'),
    description,
    wish: `Chúc mừng "${record.name}" — Khoảnh khắc tuyệt vời đã đến!`,
    targetDate,
    prevDate,
    solarText: `${pad2(targetDate.getDate())}/${pad2(targetDate.getMonth() + 1)}/${targetDate.getFullYear()} • ${timeStr}`,
    lunarText: `${pad2(lDay)}/${pad2(lMonth)}${lLeap ? ' (Nhuận)' : ''} ÂL • ${canChi.name}`,
    particleMode: preset.particleMode,
    theme: preset.theme,
  };
}

  VN.holidays = {
    HOLIDAY_DEFINITIONS,
    CUSTOM_THEMES,
    resolveHolidayOccurrence,
    resolveCustomEvent,
    getSortedUpcomingHolidays,
  };
})(window);
