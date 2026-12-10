export default function ContentContainer({
  children
}) {
  return (
    <main
      id="layout-main-content"
      className="layout-content"
      tabIndex={-1}
    >
      {children}
    </main>
  );
}