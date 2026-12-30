import type { ReactNode } from "react";
import type { BookletPage, NameBlock } from "./bookletPages";
import "./bookletPage.css";

export type BookletCover = { eventName: string; period: string | null; place: string | null; spaceName?: string; posterUrl: string | null };

/** 책자 한 쪽 (DEC-181), real A5 in millimetres. 흑백으로 복사해도 읽히게 표지 말고는 검정과 회색만 쓴다. */
export function BookletPageView({
  page,
  number,
  cover,
  groupTitle,
}: {
  page: BookletPage;
  number: number;
  cover: BookletCover;
  groupTitle: string;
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
                <span className="bk-day__title">{item.title}</span>
                <span className="bk-day__place">{item.place}</span>
              </li>
            ))}
          </ol>
        </Page>
      );
    case "groups":
      return (
        <Page number={number} title={groupTitle}>
          <Blocks blocks={page.blocks} />
        </Page>
      );
    case "rooms":
      return (
        <Page number={number} title="숙소">
          <Blocks blocks={page.blocks} />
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
    case "back":
      return (
        <section className="bk-page bk-back" aria-label="뒤표지">
          {page.contacts.length > 0 ? (
            <div className="bk-back__contacts">
              <h3>비상 연락</h3>
              <dl>
                {page.contacts.map((contact, index) => (
                  <div key={index}>
                    <dt>{contact.name}</dt>
                    {contact.phone ? <dd className="bk-back__phone">{contact.phone}</dd> : null}
                    {contact.address ? <dd>{contact.address}</dd> : null}
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
          <p className="bk-back__name">{cover.spaceName}</p>
        </section>
      );
  }
}

function CoverPage({ cover }: { cover: BookletCover }) {
  if (cover.posterUrl) {
    return (
      <section className="bk-page bk-cover bk-cover--poster" aria-label="표지">
        <img src={cover.posterUrl} alt={`${cover.eventName} 포스터`} />
      </section>
    );
  }
  return (
    <section className="bk-page bk-cover" aria-label="표지">
      <p className="bk-cover__space">{cover.spaceName}</p>
      <h3>{cover.eventName}</h3>
      <p className="bk-cover__when">{cover.period}</p>
      <p className="bk-cover__when">{cover.place}</p>
    </section>
  );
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

function Blocks({ blocks }: { blocks: NameBlock[] }) {
  return (
    <div className="bk-blocks">
      {blocks.map((block) => (
        <section key={block.key}>
          <h4>
            {block.title}
            {block.note ? <span>{block.note}</span> : null}
          </h4>
          <ul>
            {block.names.map((name, index) => (
              <li key={index} className={name.length > 6 ? "bk-wide" : undefined}>
                {name}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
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
