import logo from "../brand/uptimehmi-icon-small.svg";

/** The logo with the name of the app. */
export function Brand() {
  return (
    <div className="brand">
      <img src={logo} alt="" />
      <span>UptimeHMI</span>
    </div>
  );
}
