import type { ReactNode } from "react";
import type { CoverArt } from "./coverArt";
import { KOREA_TIME, type BookletPage } from "./bookletPages";
import "./bookletPage.css";

export type BookletCover = { eventName: string; period: string | null; place: string | null; spaceName?: string; /** 포스터가 없으면 null: 한 가지 색 표지에 행사 이름을 쓴다. */
  art: CoverArt | null };

/** 책자 한 쪽 (DEC-181), real A5 in millimetres. 흑백으로 복사해도 읽히게 표지 말고는 검정과 회색만 쓴다. */
export function BookletPageView({
  page,
  number,
  cover,
}: {
  page: BookletPage;
  number: number;
  cover: BookletCover;
}) {
  switch (page.kind) {
    case "cover":
      return <CoverPage cover={cover} />;
    case "day":
      return (
        <Page number={number} title={page.label} sub={`${page.day}일차`}>
          <ol className="bk-day">
            {page.items.map((item) => (
              <li key={item.itemId}>
                <span className="bk-day__time">
                  {item.startTime}
                  {item.endTime ? <small>–{item.endTime}</small> : null}
                </span>
                <span className="bk-day__title">
                  {item.title}
                  {item.koreaTime ? <small>{KOREA_TIME}</small> : null}
                </span>
                <span className="bk-day__place">{item.place}</span>
              </li>
            ))}
          </ol>
        </Page>
      );
    case "sharing":
      return (
        <Page number={number} title={page.title} sub={page.when}>
          <ol className="bk-sharing" start={page.firstNumber}>
            {page.questions.map((question, index) => (
              <li key={index}>
                <p>
                  <b>{page.firstNumber + index}</b>
                  {question}
                </p>
                <Lines />
              </li>
            ))}
          </ol>
        </Page>
      );
    case "memo":
      return (
        <Page number={number} title="메모">
          <Lines />
        </Page>
      );
    case "contacts":
      return (
        <Page number={number} title="비상 연락">
          <dl className="bk-contacts">
            {page.contacts.map((contact, index) => (
              <div key={index}>
                <dt>{contact.name}</dt>
                {contact.phone ? <dd className="bk-contacts__phone">{contact.phone}</dd> : null}
                {contact.address ? <dd>{contact.address}</dd> : null}
              </div>
            ))}
          </dl>
        </Page>
      );
    case "back":
      return (
        <section className={`bk-page bk-cover bk-cover--back${cover.art && !cover.art.darkBack ? " bk-cover--light" : ""}`} aria-label="뒤표지">
          {cover.art ? <img src={cover.art.back} alt="" data-photo /> : null}
          <p className="bk-cover__foot">{cover.spaceName}</p>
        </section>
      );
  }
}

/** 앞뒤 표지는 한 디자인이다: 같은 바탕이 등을 지나 이어진다. */
function CoverPage({ cover }: { cover: BookletCover }) {
  if (cover.art) {
    return (
      <section className="bk-page bk-cover" aria-label="표지">
        <img src={cover.art.front} alt={`${cover.eventName} 포스터`} />
      </section>
    );
  }
  return (
    <section className="bk-page bk-cover" aria-label="표지">
      <h3 className={nameSize(cover.eventName)}>{cover.eventName}</h3>
      <p className="bk-cover__foot">
        <b>{cover.period}</b>
        {cover.place}
      </p>
    </section>
  );
}

/** 긴 행사 이름이 날짜와 부딪히지 않게 두 단계로 줄인다. */
function nameSize(name: string): string | undefined {
  if (name.length > 48) return "bk-cover__name--long";
  return name.length > 22 ? "bk-cover__name--mid" : undefined;
}

function Page({ number, title, sub, children }: { number: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="bk-page" aria-label={`${number}쪽 ${title}`}>
      <header>
        <h3>{title}</h3>
        {sub ? <span>{sub}</span> : null}
      </header>
      <div className="bk-body">{children}</div>
      <footer className={number % 2 === 0 ? "bk-folio bk-folio--left" : "bk-folio"}>{number}</footer>
    </section>
  );
}

/** 손으로 적는 줄. 남는 높이만큼만 보인다. 배경 그림은 인쇄에서 빠질 수 있어 진짜 줄로 긋는다. */
function Lines() {
  return (
    <div className="bk-lines" aria-hidden="true">
      {Array.from({ length: 20 }, (_, index) => (
        <i key={index} />
      ))}
    </div>
  );
}
