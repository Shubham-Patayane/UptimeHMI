/** How to log on this PC when the page was not opened from the app. */
export function OpenFromApp() {
  return (
    <div className="datalog-note">
      <p>
        Each PC saves its own files, and the UptimeHMI app on that PC does the work. This page was
        not opened from the app, so it cannot set up logging here. To log on this PC:
      </p>
      <ol>
        <li>
          Open <b>UptimeHMI</b> on this PC.
        </li>
        <li>
          Under <b>Client</b>, choose this server or enter <b className="mono">{location.host}</b>,
          and select <b>Connect</b>.
        </li>
        <li>
          Select <b>Open screens</b> if nothing opens by itself, and use <b>Data logging</b> there.
          Leave the app running, minimised if you like, otherwise logging stops.
        </li>
      </ol>
      <p>To save the files on the server PC instead, use the card below. It needs no app.</p>
    </div>
  );
}
