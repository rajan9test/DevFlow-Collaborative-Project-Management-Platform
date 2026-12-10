export default function UnavailableNotice({ title, children }) {
  return (
    <div className="unavailable-notice" role="status">
      <span className="unavailable-icon" aria-hidden="true">i</span>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </div>
  );
}
