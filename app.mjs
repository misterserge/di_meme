import "reflect-metadata";
import express from "express";
import { container, injectable, inject, Lifecycle } from "tsyringe";

// ===== Утилита для наглядности: генерим id экземпляра =====
let nextId = 1;
const makeId = (name) => `${name}#${nextId++}`;

// ===== 1) Singleton =====
@injectable()
class ConfigService {
  id = makeId("Config");
  getAppName() { return "DI Demo"; }
}
// Регистрируем как singleton
container.register(ConfigService, { useClass: ConfigService }, { lifecycle: Lifecycle.Singleton });

// ===== 2) Scoped (per-request) =====
// Будем регистрировать в дочернем контейнере на каждый запрос
@injectable()
class RequestContext {
  id = makeId("ReqCtx");
  constructor() {
    this.startedAt = Date.now();
  }
}

// ===== 3) Transient =====
@injectable()
class HelperService {
  id = makeId("Helper");
  doWork() { return "done"; }
}
// transient по умолчанию
container.register(HelperService, { useClass: HelperService }); // Lifecycle.Transient

// ===== Сервис, который использует все три =====
@injectable()
class HandlerService {
  constructor(
    private cfg = inject(ConfigService),
    private ctx = inject(RequestContext),
    private helper = inject(HelperService)
  ) {}
}

container.register(HandlerService, { useClass: HandlerService }); // transient

// ===== Express-приложение =====
const app = express();

// Мидлвар: создаём scope (child container) НА КАЖДЫЙ ЗАПРОС
app.use((req, res, next) => {
  // создаём дочерний контейнер
  const scope = container.createChildContainer();

  // Регистрируем scoped-зависимости в этом scope:
  scope.register(RequestContext, { useClass: RequestContext }, { lifecycle: Lifecycle.Singleton });
  // Важно: в child-контейнере singleton == "один на этот scope"

  // Кладём scope в req для дальнейшего использования
  req.scope = scope;
  next();
});

// Роут, показывающий id экземпляров
app.get("/info", (req, res) => {
  const scope = req.scope;

  // Разные resolve для демонстрации transient
  const h1 = scope.resolve(HandlerService);
  const h2 = scope.resolve(HandlerService); // новый transient экземпляр

  const cfg1 = scope.resolve(ConfigService); // singleton верхнего контейнера (один на всё приложение)
  const cfg2 = container.resolve(ConfigService); // тот же самый

  const ctx1 = scope.resolve(RequestContext); // singleton ВНУТРИ scope → один на запрос
  const ctx2 = scope.resolve(RequestContext); // тот же самый

  const helper1 = scope.resolve(HelperService); // transient
  const helper2 = scope.resolve(HelperService); // новый transient

  res.json({
    appName: cfg1.getAppName(),
    singleton_config_ids_equal: cfg1.id === cfg2.id,
    scoped_ctx_ids_equal_within_request: ctx1.id === ctx2.id,
    transient_helper_ids_equal: helper1.id === helper2.id,

    // Показать конкретные id экземпляров
    ids: {
      config: cfg1.id,
      requestContext: ctx1.id,
      handler1: h1.id,
      handler2: h2.id,
      helper1: helper1.id,
      helper2: helper2.id
    }
  });
});

// Запуск
app.listen(3000, () => {
  console.log("http://localhost:3000/info");
});
