// The copyright line at the bottom of every signed-in page.
export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="footer">
      <p>All rights reserved. Copyright © {year} </p>
      <p> | </p>
      <p>
        <span className="footer-credit">
         Built @ Codewave by Praveen Kumar KV
        </span>
      </p>
    </footer>
  );
}
