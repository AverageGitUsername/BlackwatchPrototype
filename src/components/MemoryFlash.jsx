export default function MemoryFlash({ flashKey }) {
  if (!flashKey) return null;
  return <div key={flashKey} className="memory-flash is-active" aria-hidden="true" />;
}
