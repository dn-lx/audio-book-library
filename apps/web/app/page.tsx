/**
 * The home page. AccountGate decides who you are (signed in or guest);
 * only then is ReaderApp, the actual library and reader, shown.
 */
import ReaderApp from "../features/library/reader-app";
import AccountGate from "../components/account-gate";
export default function Page(){return <AccountGate><ReaderApp/></AccountGate>}
