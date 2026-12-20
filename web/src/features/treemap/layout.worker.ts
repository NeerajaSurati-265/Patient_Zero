/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import { createLayoutApi } from './layoutApi';

Comlink.expose(createLayoutApi());
