import nodemailer from "nodemailer";
// Invitations may only be sent from Netcozy mailboxes, through their own host.
const hosts = {
  "netcozyconnect.com": "mail.privateemail.com",
  "netcozy.com": "smtp.hostinger.com",
};
export function mailHost(from) {
  const match = /^[^\s@]+@([^\s@]+)$/.exec(from ?? "");
  const domain = match?.[1].toLowerCase() ?? "";
  return Object.hasOwn(hosts, domain) ? hosts[domain] : null;
}
export async function sendInvitation(
  { from, password, to, origin },
  createTransport = nodemailer.createTransport,
) {
  const host = mailHost(from);
  if (!host) throw new Error("Sender must be a Netcozy address");
  const transport = createTransport({
    host,
    port: 465,
    secure: true,
    auth: { user: from, pass: password },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  const result = await transport.sendMail({
    from: { name: "Netcozy Connect", address: from },
    to: [to],
    subject: "Your invitation to Netcozy Connect",
    text:
      "You requested an invitation to Netcozy Connect. Create your account with this email address and complete your profile to connect with employers and job seekers.\n\n" +
      origin +
      "/signup\n\nIf you did not request this invitation, you can ignore it. We will not send reminders.",
  });
  if (result.accepted?.length !== 1) throw new Error("Invitation not accepted");
}
