import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import "./PublicHome.css";
import "./PublicHistory.css";
import { PublicHeader } from "./PublicHeader";
import { qrPath } from "./qrPath";
import { ScrollTopButton } from "./ScrollTopButton";
import { useScrollReveal } from "./useScrollReveal";

/** Stagger position, read by PublicHistory.css as `--i`. */
function order(index: number) {
  return { "--i": index } as CSSProperties;
}

const TITLE = ["한", "장면씩", "쌓아", "온,"];
const QR = qrPath("https://scene.greengroove.app");

function QrPicture() {
  return (
    <svg className="history-ui__qr" viewBox={`0 0 ${QR.size} ${QR.size}`} aria-hidden="true">
      <path d={QR.d} />
    </svg>
  );
}

function Chips({ items, on }: { items: string[]; on?: string }) {
  return (
    <span className="history-ui__chips">
      {items.map((item) => (
        <span key={item} className={`history-ui__chip${item === on ? " history-ui__chip--on" : ""}`}>
          {item}
        </span>
      ))}
    </span>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <span className="history-ui__row">
      <span>{label}</span>
      {children}
    </span>
  );
}

const DONE = <span className="history-ui__check">✓</span>;

const KINDS = [
  { name: "수련회", words: ["또래", "집회", "조", "조장"] },
  { name: "성경학교", words: ["나이", "예배", "반", "교사"] },
  { name: "워크숍", words: ["소속", "세션", "조", "조장"] },
];
const WORD_PLACES = ["신청서 질문", "일정", "편성", "이끄는 사람"];

/** 0.9: choosing the kind of event changes the words, as in the app (eventKinds.ts). */
function KindPicker() {
  const [kind, setKind] = useState(KINDS[0]);
  return (
    <>
      <div className="history-ui__chips">
        {KINDS.map((item) => (
          <button
            key={item.name}
            type="button"
            className="history-ui__kind"
            aria-pressed={item === kind}
            onClick={() => setKind(item)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="history-ui__two">
        {WORD_PLACES.map((place, index) => (
          <div key={place} className="history-ui__card">
            <small>{place}</small>
            <strong className="history-ui__word">{kind.words[index]}</strong>
          </div>
        ))}
      </div>
    </>
  );
}

type Scene = { version: string; date: string; title: string; items: string[]; picture: ReactNode };

/** One scene per 0.x: the day it started and what people could do from then on. */
const SCENES: Scene[] = [
  {
    version: "0.1",
    date: "2026년 10월 20일",
    title: "참가 신청을 받기 시작했어요",
    items: ["행사 만들기", "신청서 질문 직접 구성", "운영자 초대"],
    picture: (
      <>
        <strong>겨울 수련회</strong>
        <span className="history-ui__field">박요한</span>
        <span className="history-ui__field">010-0000-0000</span>
        <Chips items={["전체 참석", "부분 참석"]} on="전체 참석" />
        <span className="history-ui__submit">신청하기</span>
      </>
    ),
  },
  {
    version: "0.2",
    date: "2026년 11월 17일",
    title: "현장에서 QR로 체크인해요",
    items: ["휴대폰 카메라로 QR 스캔", "끌어 놓기로 조 편성", "식수·숙박·차량 집계"],
    picture: (
      <>
        <div className="history-ui__two">
          <QrPicture />
          <div className="history-ui__card">
            <strong>1조</strong>
            <Chips items={["김은혜", "정다니엘", "박요한"]} on="박요한" />
            <strong>2조</strong>
            <Chips items={["최하늘", "오주원"]} />
          </div>
        </div>
        <span className="history-ui__toast">{DONE}박요한 도착</span>
      </>
    ),
  },
  {
    version: "0.3",
    date: "2026년 11월 20일",
    title: "참가자 화면이 생겼어요",
    items: ["지금 일정과 다음 일정", "공지와 알림", "신청 내용 직접 수정하기"],
    picture: (
      <div className="history-ui__phone">
        <strong>겨울 수련회</strong>
        <div className="history-ui__card history-ui__card--now">
          <small>지금 · 14:00</small>
          <strong>조별 모임</strong>
          <small>다음 · 16:00 자유 시간</small>
        </div>
        <div className="history-ui__card">
          <small>공지</small>
          <strong>저녁 집회 장소가 바뀌었어요</strong>
        </div>
        <div className="history-ui__card">
          <small>내 조</small>
          <strong>1조</strong>
        </div>
      </div>
    ),
  },
  {
    version: "0.4",
    date: "2026년 11월 25일",
    title: "숙소와 식수까지 챙겨요",
    items: ["숙소 배정", "식사별 예정·도착 인원", "조장이 보는 조원 화면", "오프라인에서도 일정과 QR 보기"],
    picture: (
      <>
        <div className="history-ui__two">
          <div className="history-ui__card">
            <Row label={<strong>301호</strong>}>
              <small>3/4</small>
            </Row>
            <Chips items={["박요한", "오주원", "정다니엘"]} />
          </div>
          <div className="history-ui__card">
            <Row label={<strong>302호</strong>}>
              <small>2/4</small>
            </Row>
            <Chips items={["김은혜", "최하늘"]} />
          </div>
        </div>
        <div className="history-ui__card">
          {[
            { meal: "아침", count: 42 },
            { meal: "점심", count: 48 },
            { meal: "저녁", count: 51 },
          ].map(({ meal, count }) => (
            <span key={meal} className="history-ui__meal">
              {meal}
              <span className="history-ui__track">
                <span className="history-ui__bar" style={{ width: `${(count / 60) * 100}%` }} />
              </span>
              <strong>{count}명</strong>
            </span>
          ))}
        </div>
      </>
    ),
  },
  {
    version: "0.5",
    date: "2026년 12월 3일",
    title: "누구나 시작하고, AI가 도와요",
    items: ["교회·단체 직접 만들기", "휴대폰 알림", "AI 공지 다듬기·조 편성·일정 정리", "엑셀로 다운로드"],
    picture: (
      <>
        <div className="history-ui__card">
          <small>내가 쓴 공지</small>
          <span>내일 9시 출발 늦지마세요 준비물 챙기기</span>
        </div>
        <div className="history-ui__card history-ui__card--ai">
          <small>AI로 다듬기</small>
          <strong>내일 오전 9시에 출발해요</strong>
          <span>준비물을 챙겨 늦지 않게 와 주세요.</span>
        </div>
        <span className="history-ui__toast">SCENE · 새 공지가 올라왔어요</span>
      </>
    ),
  },
  {
    version: "0.6",
    date: "2026년 12월 10일",
    title: "필요한 기능만 골라 더해요",
    items: ["행사마다 기능 켜고 끄기", "차량 배차와 귀가 확인", "명찰 디자인과 인쇄", "카카오 로그인"],
    picture: (
      <div className="history-ui__two">
        <div className="history-ui__card history-ui__card--loose">
          {[
            { name: "조 편성", on: true },
            { name: "숙소", on: true },
            { name: "식수", on: false },
            { name: "차량", on: true },
            { name: "설문", on: false },
          ].map(({ name, on }, index) => (
            <Row key={name} label={name}>
              <span className={`history-ui__switch${on ? " history-ui__switch--on" : ""}`} style={order(index)} />
            </Row>
          ))}
        </div>
        <div className="history-ui__tag">
          <small>겨울 수련회</small>
          <strong>박요한</strong>
          <span>1조</span>
        </div>
      </div>
    ),
  },
  {
    version: "0.7",
    date: "2026년 12월 14일",
    title: "처음 맡아도 순서대로 준비해요",
    items: ["세 단계로 행사 만들기", "날짜 붙은 준비 일정", "지금 할 일", "다크 모드"],
    picture: (
      <>
        <div className="history-ui__plan">
          {[
            { day: "D-40", task: "장소 계약" },
            { day: "D-30", task: "신청 열기" },
            { day: "D-14", task: "차량 배정" },
            { day: "D-7", task: "조 편성" },
          ].map(({ day, task }, index) => (
            <span key={day} className="history-ui__plan-step" style={order(index)}>
              <strong>{day}</strong>
              <small>{task}</small>
            </span>
          ))}
        </div>
        <div className="history-ui__card">
          <small>지금 할 일</small>
          <Row label={<strong>신청 열기</strong>}>
            <span className="history-ui__chip history-ui__chip--on">오늘</span>
          </Row>
          <Row label="운영진 초대">
            <span className="history-ui__chip">D-28</span>
          </Row>
        </div>
      </>
    ),
  },
  {
    version: "0.8",
    date: "2026년 12월 15일",
    title: "온 가족도, 해외 행사도",
    items: ["보호자 한 명이 여러 아이 신청", "가족 QR 하나로 체크인", "회비와 입금 확인", "행사별 시간대와 항공편"],
    picture: (
      <>
        <div className="history-ui__two">
          <QrPicture />
          <div className="history-ui__card">
            <strong>우리 가족</strong>
            <Row label="하늘">{DONE}</Row>
            <Row label="바다">{DONE}</Row>
            <Row label="한별">
              <small>대기</small>
            </Row>
          </div>
        </div>
        <div className="history-ui__card">
          <Row label="서울 → 마닐라">
            <strong>현지 13:00</strong>
          </Row>
          <Row label="회비">
            <strong className="history-ui__paid">입금 확인</strong>
          </Row>
        </div>
      </>
    ),
  },
  {
    version: "0.9",
    date: "2026년 12월 21일",
    title: "행사에 맞춰 화면이 바뀌어요",
    items: ["행사 종류별 신청서와 용어", "띄엄띄엄 떨어진 날짜", "답에 따라 바뀌는 질문", "날마다 도착·귀가 기록"],
    picture: <KindPicker />,
  },
];

function sceneId(version: string) {
  return `v${version.replace(".", "-")}`;
}

/**
 * Follows the page: the line fills down to where the reader is, passed scenes light up, and the film strip
 * runs sideways until the reader moves it by hand. Off with reduced motion.
 */
function useHistoryScroll() {
  const film = useRef<HTMLElement>(null);
  const line = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const strip = film.current;
    const list = line.current;
    if (!strip || !list) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const scenes = [...list.children];
    let frame = 0;
    let held = false;

    function draw() {
      frame = 0;
      if (!strip || !list) return;
      const here = window.innerHeight * 0.6;
      const box = list.getBoundingClientRect();
      const tops = scenes.map((scene) => {
        const { top, height } = scene.getBoundingClientRect();
        return window.innerWidth >= 768 ? top + height / 2 : top + 72;
      });
      const filmBottom = strip.getBoundingClientRect().bottom + window.scrollY;
      const filled = box.height > 0 ? (here - box.top) / box.height : 0;
      list.style.setProperty("--filled", String(Math.min(1, Math.max(0, filled))));
      scenes.forEach((scene, index) => scene.classList.toggle("is-past", tops[index] < here));
      if (!held) {
        const run = Math.min(1, Math.max(0, window.scrollY / Math.max(1, filmBottom - 64)));
        strip.scrollLeft = (strip.scrollWidth - strip.clientWidth) * run;
      }
    }
    function queue() {
      if (!frame) frame = window.requestAnimationFrame(draw);
    }
    function hold(event: Event) {
      if (event instanceof WheelEvent && Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      held = true;
    }

    list.classList.add("public-history__scenes--follow");
    draw();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    const holds = ["pointerdown", "wheel", "keydown"];
    for (const type of holds) strip.addEventListener(type, hold, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      for (const type of holds) strip.removeEventListener(type, hold);
      list.classList.remove("public-history__scenes--follow");
    };
  }, []);

  return { film, line };
}

/** /history: what SCENE became, one scene per version (#1367). Reached from the foot of the landing. */
export function PublicHistory() {
  const root = useScrollReveal("public-history--reveal");
  const { film, line } = useHistoryScroll();

  // The link sits at the very bottom of the landing; without this the page would open there too.
  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  return (
    <div className="public-home-page" data-theme="dark">
      <PublicHeader login={false} participantEntry />
      <main className="public-home public-history" ref={root}>
        <h1 className="public-home__title public-history__title" aria-label="한 장면씩 쌓아 온, SCENE">
          <span className="public-home__title-line">
            {TITLE.map((word, index) => (
              <span key={word}>
                <span className="public-home__word" style={{ animationDelay: `${index * 90}ms` }}>
                  {word}
                </span>{" "}
              </span>
            ))}
            <br />
          </span>
          <span className="public-home__title-line">
            <span className="public-home__word public-home__word--accent" style={{ animationDelay: "360ms" }}>
              SCENE
            </span>
          </span>
        </h1>

        <nav className="public-history__film" aria-label="장면 고르기" ref={film}>
          <ol className="public-history__frames">
            {SCENES.map(({ version, date, picture }) => (
              <li key={version}>
                <a className="public-history__frame" href={`#${sceneId(version)}`} aria-label={`${version} 장면`}>
                  <span className="public-history__thumb" inert>
                    <div className="history-ui">{picture}</div>
                  </span>
                  <span className="public-history__frame-name">
                    <strong>{version}</strong>
                    {date.replace("2026년 ", "")}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <ol className="public-history__scenes" ref={line}>
          {SCENES.map(({ version, date, title, items, picture }) => (
            <li key={version} id={sceneId(version)} className="public-history__scene">
              <div data-reveal="text">
                <p className="public-history__version">{version}</p>
                <p className="public-history__date">{date}</p>
                <h2 className="public-history__name">{title}</h2>
                <ul className="public-history__items">
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="public-history__stage" data-reveal="stage">
                <div className="history-ui">{picture}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="public-history__next">
          <p className="public-history__version">1.0</p>
          <p className="public-history__next-name">다음 장면</p>
        </div>

        <footer className="public-home__footer">
          <Link className="public-home__footer-brand public-home__footer-link" to="/">
            <span className="scene-wordmark">SCENE</span>
          </Link>
          <span className="public-home__footer-copy">
            <Link className="public-home__footer-link" to="/terms">
              이용약관
            </Link>
            <Link className="public-home__footer-link public-home__footer-link--strong" to="/privacy">
              개인정보처리방침
            </Link>
            © SCENE
          </span>
        </footer>
        <ScrollTopButton />
      </main>
    </div>
  );
}
