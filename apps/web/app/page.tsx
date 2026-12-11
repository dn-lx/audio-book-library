/**
 * The home page. AccountGate decides who you are (signed in or guest);
 * only then is ReaderApp, the actual library and reader, shown.
 */
import ReaderApp from "../components/ReaderApp";
import AccountGate from "../components/AccountGate";
export default function Page(){return <AccountGate><ReaderApp/></AccountGate>}
