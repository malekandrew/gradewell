import { useEffect, useState } from "react";
import { appInfo } from "./lib/api";
import { Library } from "./screens/Library";

export function App() {
  const [version, setVersion] = useState("");

  useEffect(() => {
    void appInfo().then((i) => setVersion(i.version));
  }, []);

  return <Library version={version} />;
}
