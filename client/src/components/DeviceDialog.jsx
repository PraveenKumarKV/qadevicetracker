import ActionDialog from './ActionDialog.jsx';
import RequestDialog from './RequestDialog.jsx';

// Picks the right dialog: asking for a device, or take / return / hand over.
export default function DeviceDialog(props) {
  return props.kind === 'request' ? <RequestDialog {...props} /> : <ActionDialog {...props} />;
}
