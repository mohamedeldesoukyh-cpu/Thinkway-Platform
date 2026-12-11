import styles from "@/features/profile-analytics/report.module.css";

export default function ProfileAnalyticsLoading() {
  return <ReportSkeleton />;
}

function ReportSkeleton() {
  return <div className={styles.report} role="status" aria-label="Loading Profile Analytics">
    <div className={styles.skeleton} aria-hidden="true">
      <i /><b /><b /><b /><b />
      <div className={styles.leadMetrics}><strong /><strong /><strong /></div>
    </div>
  </div>;
}