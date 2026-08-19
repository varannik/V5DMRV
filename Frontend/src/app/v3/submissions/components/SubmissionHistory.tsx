"use client";

import React from "react";
import { Empty, Spin } from "antd";
import styles from "../../v3.module.css";

interface SubmissionHistoryProps {
  events: Array<{
    id: string;
    title: string;
    detail?: string;
    timestamp?: string;
    status?: string;
  }>;
  loading?: boolean;
}

export default function SubmissionHistory({ events, loading }: SubmissionHistoryProps) {
  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  if (events.length === 0) {
    return <Empty description="No submission history yet." />;
  }

  return (
    <section className={styles.submissionHistory}>
      <h2 className={styles.sectionTitle}>Submission history</h2>
      <ul className={styles.submissionTimeline}>
        {events.map((event) => (
          <li key={event.id} className={styles.submissionEvent}>
            <div className={styles.submissionEventTitle}>{event.title}</div>
            {event.timestamp ? (
              <div className={styles.submissionEventDate}>
                {new Date(event.timestamp).toLocaleString("en-GB")}
              </div>
            ) : null}
            {event.detail ? (
              <div className={styles.submissionEventDetail}>{event.detail}</div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
