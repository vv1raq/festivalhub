import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../services/password.js";

interface SeedEvent {
  category: string;
  venue: string;
  title: string;
  slug: string;
  description: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  image_path: string | null;
}

export function seed(db: DatabaseSync): void {
  const row = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  if (row.c > 0) return;

  const insertCategory = db.prepare("INSERT INTO categories (name, slug) VALUES (?, ?)");
  const insertVenue = db.prepare("INSERT INTO venues (name, city, address) VALUES (?, ?, ?)");
  const insertUser = db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)");
  const insertEvent = db.prepare(`
    INSERT INTO events (category_id, venue_id, title, slug, description, starts_at, ends_at, capacity, image_path)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertReg = db.prepare(
    "INSERT OR IGNORE INTO registrations (user_id, event_id, status, created_at) VALUES (?, ?, ?, ?)"
  );
  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");

  const tx = db.prepare("BEGIN IMMEDIATE");
  const commit = db.prepare("COMMIT");
  const rollback = db.prepare("ROLLBACK");

  tx.run();
  try {
    const categories = [
      ["Концерты", "concerts"],
      ["Мастер-классы", "workshops"],
      ["Лекции", "lectures"],
      ["Театр и перформанс", "theatre"],
      ["Еда и маркет", "food-market"],
    ] as const;
    for (const [name, slug] of categories) insertCategory.run(name, slug);

    const venues = [
      ["Главная сцена", "Москва", "Парк Горького, Пушкинская наб., 1"],
      ["Лофт «Сцена»", "Москва", "ул. Большая Новодмитровская, 36"],
      ["Летняя веранда", "Москва", "ВДНХ, просп. Мира, 119"],
    ] as const;
    for (const [name, city, address] of venues) insertVenue.run(name, city, address);

    const password = hashPassword("Festival123!");
    const users: Array<[string, string, string, string]> = [
      ["Анна Петрова", "anna@example.com", password, "visitor"],
      ["Иван Смирнов", "ivan@example.com", password, "visitor"],
      ["Мария Кузнецова", "maria@example.com", password, "visitor"],
      ["Дмитрий Орлов", "dmitry@example.com", password, "visitor"],
      ["Елена Волкова", "elena@example.com", password, "visitor"],
      ["Алексей Новиков", "alexey@example.com", password, "visitor"],
      ["Ольга Соколова", "olga@example.com", password, "visitor"],
      ["Никита Лебедев", "nikita@example.com", password, "visitor"],
      ["Татьяна Морозова", "tatyana@example.com", password, "visitor"],
      ["Организатор Фестиваля", "organizer@festivalhub.ru", hashPassword("Admin123!"), "organizer"],
    ];
    for (const u of users) insertUser.run(...u);

    const events: SeedEvent[] = [
      { category: "concerts", venue: "Главная сцена", title: "Открытие фестиваля: Ночной джем", slug: "otkrytie-festivalya-nochnoy-dzhem", description: "Большой концерт-открытие с живым бэндом, импровизациями и гостями фестиваля. Приходите раньше, чтобы занять место у сцены.", starts_at: "2027-07-10 18:00", ends_at: "2027-07-10 20:00", capacity: 150, image_path: "/uploads/seed-concert.png" },
      { category: "concerts", venue: "Главная сцена", title: "Инди-вечер на закате", slug: "indi-vecher-na-zakate", description: "Три независимые группы, открытая площадка и закат над парком. Лёгкий звук, тёплая атмосфера.", starts_at: "2027-07-10 20:30", ends_at: "2027-07-10 22:30", capacity: 120, image_path: "/uploads/seed-indie.png" },
      { category: "concerts", venue: "Летняя веранда", title: "Акустика у фонтанов", slug: "akustika-u-fontanov", description: "Камерный акустический сет с гитарой и вокалом. Идеально для спокойного вечера.", starts_at: "2027-07-11 17:00", ends_at: "2027-07-11 18:30", capacity: 60, image_path: "/uploads/seed-acoustic.png" },
      { category: "workshops", venue: "Лофт «Сцена»", title: "Мастер-класс по городской фотографии", slug: "master-klass-gorodskaya-fotografiya", description: "Учимся видеть город, работать со светом и композицией. Возьмите телефон или камеру.", starts_at: "2027-07-10 12:00", ends_at: "2027-07-10 14:00", capacity: 25, image_path: "/uploads/seed-photo.png" },
      { category: "workshops", venue: "Лофт «Сцена»", title: "Плакат своими руками: шелкография", slug: "plakat-shelkografiya", description: "Напечатаем фестивальный постер вручную. Все материалы включены, заберёте работу с собой.", starts_at: "2027-07-10 15:00", ends_at: "2027-07-10 17:00", capacity: 20, image_path: "/uploads/seed-print.png" },
      { category: "workshops", venue: "Летняя веранда", title: "Керамика: кружка за два часа", slug: "keramika-kruzhka-za-dva-chasa", description: "Базовые приёмы работы с глиной. Сделаете свою кружку под руководством мастера.", starts_at: "2027-07-11 11:00", ends_at: "2027-07-11 13:00", capacity: 16, image_path: "/uploads/seed-ceramics.png" },
      { category: "workshops", venue: "Лофт «Сцена»", title: "Диджейский сет для начинающих", slug: "didzheyskiy-set-dlya-nachinayushchikh", description: "Разберём основы сведения, битмэтчинга и работы с контроллером. Практика на оборудовании.", starts_at: "2027-07-11 14:00", ends_at: "2027-07-11 16:00", capacity: 12, image_path: "/uploads/seed-dj.png" },
      { category: "lectures", venue: "Лофт «Сцена»", title: "Как устроены городские фестивали", slug: "kak-ustroeny-gorodskie-festivali", description: "Организаторы расскажут о закулисье: команда, бюджет, безопасность и работа с артистами.", starts_at: "2027-07-10 11:00", ends_at: "2027-07-10 12:30", capacity: 40, image_path: "/uploads/seed-lecture.png" },
      { category: "lectures", venue: "Лофт «Сцена»", title: "Устойчивая мода: что можно сделать уже сейчас", slug: "ustoychivaya-moda-lekciya", description: "Разговор о переработке, локальных брендах и осознанном потреблении без морализаторства.", starts_at: "2027-07-11 13:00", ends_at: "2027-07-11 14:30", capacity: 35, image_path: "/uploads/seed-fashion.png" },
      { category: "lectures", venue: "Главная сцена", title: "История уличной музыки", slug: "istoriya-ulichnoy-muzyki", description: "От дворовых ансамблей до больших фестивалей: как уличная сцена меняла городскую культуру.", starts_at: "2027-07-11 15:00", ends_at: "2027-07-11 16:30", capacity: 80, image_path: "/uploads/seed-street.png" },
      { category: "theatre", venue: "Главная сцена", title: "Пластический спектакль «Город»", slug: "plasticheskiy-spektakl-gorod", description: "Без слов — только движение, свет и звук. История о ритме большого города.", starts_at: "2027-07-10 16:00", ends_at: "2027-07-10 17:30", capacity: 90, image_path: "/uploads/seed-theatre.png" },
      { category: "theatre", venue: "Летняя веранда", title: "Импровизационное шоу", slug: "improvizatsionnoe-shou", description: "Актёры создают спектакль прямо на глазах у зрителей. Каждое шоу — уникальное.", starts_at: "2027-07-11 18:00", ends_at: "2027-07-11 19:30", capacity: 70, image_path: "/uploads/seed-improv.png" },
      { category: "food-market", venue: "Летняя веранда", title: "Гастромаркет: вкусы города", slug: "gastromarket-vkusy-goroda", description: "Локальные производители, фермеры и уличная еда. Дегустации и разговоры о еде.", starts_at: "2027-07-10 12:00", ends_at: "2027-07-10 18:00", capacity: 200, image_path: "/uploads/seed-food.png" },
      { category: "food-market", venue: "Летняя веранда", title: "Кофейная лаборатория", slug: "kofeynaya-laboratoriya", description: "Пробуем разные способы заваривания, сравниваем зёрна и учимся готовить дома.", starts_at: "2027-07-11 10:00", ends_at: "2027-07-11 12:00", capacity: 30, image_path: "/uploads/seed-coffee.png" },
      { category: "food-market", venue: "Главная сцена", title: "Пикник с локальными брендами", slug: "piknik-s-lokalnymi-brendami", description: "Большой пикник на траве: еда, музыка и марка с товарами от локальных производителей.", starts_at: "2027-07-11 12:30", ends_at: "2027-07-11 15:30", capacity: 180, image_path: "/uploads/seed-picnic.png" },
    ];

    const catIdStmt = db.prepare("SELECT id FROM categories WHERE slug = ?");
    const venueIdStmt = db.prepare("SELECT id FROM venues WHERE name = ?");

    for (const e of events) {
      insertEvent.run(
        (catIdStmt.get(e.category) as { id: number }).id,
        (venueIdStmt.get(e.venue) as { id: number }).id,
        e.title,
        e.slug,
        e.description,
        e.starts_at,
        e.ends_at,
        e.capacity,
        e.image_path
      );
    }

    const registrations: Array<[number, number, string, string]> = [
      [1, 1, "confirmed", "2026-06-20 10:00:00"],
      [2, 1, "confirmed", "2026-06-20 10:05:00"],
      [3, 1, "confirmed", "2026-06-20 10:10:00"],
      [4, 2, "confirmed", "2026-06-21 09:00:00"],
      [5, 2, "confirmed", "2026-06-21 09:30:00"],
      [1, 4, "confirmed", "2026-06-22 12:00:00"],
      [2, 4, "confirmed", "2026-06-22 12:10:00"],
      [6, 5, "confirmed", "2026-06-22 13:00:00"],
      [7, 5, "confirmed", "2026-06-22 13:05:00"],
      [8, 6, "confirmed", "2026-06-23 11:00:00"],
      [9, 7, "confirmed", "2026-06-23 11:20:00"],
      [1, 8, "confirmed", "2026-06-24 10:00:00"],
      [3, 8, "confirmed", "2026-06-24 10:15:00"],
      [4, 9, "confirmed", "2026-06-24 11:00:00"],
      [5, 10, "confirmed", "2026-06-24 12:00:00"],
      [6, 11, "confirmed", "2026-06-25 09:00:00"],
      [7, 12, "confirmed", "2026-06-25 09:30:00"],
      [8, 13, "confirmed", "2026-06-25 10:00:00"],
      [9, 13, "confirmed", "2026-06-25 10:05:00"],
      [2, 14, "confirmed", "2026-06-25 11:00:00"],
      [3, 15, "confirmed", "2026-06-25 12:00:00"],
      [1, 13, "confirmed", "2026-06-26 08:00:00"],
      [4, 15, "cancelled", "2026-06-26 09:00:00"],
    ];
    for (const r of registrations) insertReg.run(...r);

    insertSetting.run("festival_name", "FESTIVAL HUB");
    insertSetting.run("festival_dates", "10–11 июля 2027");
    insertSetting.run("festival_city", "Москва");

    commit.run();
  } catch (e) {
    rollback.run();
    throw e;
  }
}
