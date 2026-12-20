import type { ReactNode } from "react";
import { assetUrl } from "../base.ts";
import { ReportLink, type ReportContext } from "../ReportLink.tsx";
import styles from "./Menu.module.css";

interface MenuProps {
  readonly report: ReportContext;
  /** The buttons that a larger window has beside the table. */
  readonly children: ReactNode;
}

/** What the fifth tab of the phone table shows: the buttons beside the table and the footer. */
export function Menu({ report, children }: MenuProps) {
  return (
    <>
      <div className={styles.actions}>{children}</div>
      <div className={styles.publisher}>
        <ReportLink {...report} />
        <img src={assetUrl("brand/plepic-games-wordmark.svg")} alt="Plepic Games" width="160" />
      </div>
    </>
  );
}
