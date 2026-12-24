/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { PublicProfile } from "./features/appreciation/PublicProfile";
import { OrderPage } from "./features/appreciation/Checkout";
import "./base.css";

function App() {
  const path = location.pathname.replace(/\/$/, "");
  if (!path) return <main className="public-page public-state">
    <h1>Find a contributor</h1>
    <form onSubmit={event => {
      event.preventDefault();
      const username = new FormData(event.currentTarget).get("username");
      if (typeof username === "string" && /^[a-z0-9]{7,20}$/.test(username)) location.assign("/" + username);
    }}>
      <label>Username <input name="username" required pattern="[a-z0-9]{7,20}" autoCapitalize="none"/></label>
      <p>Use 7 to 20 lowercase letters or digits.</p>
      <button>Open profile</button>
    </form>
    <p><a href="/contributor/login">Contributor sign in</a></p>
    <p><a href={import.meta.env.VITE_WEBSITE_URL}>About ARSR</a></p>
  </main>;
  const order = /^\/orders\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.exec(path);
  if (order) return <OrderPage id={order[1]}/>;
  const profile = /^\/(?:c\/)?([a-z0-9]{7,20})(?:\/appreciate)?$/.exec(path);
  return <PublicProfile username={profile?.[1] ?? ""}/>;
}

createRoot(document.getElementById("root")!).render(<App/>);
