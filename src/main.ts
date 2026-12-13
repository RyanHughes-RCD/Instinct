// M1: the app is a debug page for the simulator.
import './style.css';
import { mountBehemothDebug } from './debug/behemothPage';

mountBehemothDebug(document.getElementById('app')!);
