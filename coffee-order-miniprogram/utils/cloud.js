/**
 * 云开发调用封装。
 *
 * 约定：云函数统一返回 { ok, data, code, message }，
 * 这里把 ok === false 转成带 code 的 Error，页面只需要 catch。
 */
const config = require('../config')

function isEnabled() {
  return !!(config.cloudEnvId && typeof wx !== 'undefined' && wx.cloud)
}

function init() {
  if (!isEnabled()) {
    return
  }
  wx.cloud.init({
    env: config.cloudEnvId,
    traceUser: true
  })
}

function call(name, data) {
  if (!isEnabled()) {
    return Promise.reject(new Error('CLOUD_DISABLED'))
  }
  return wx.cloud.callFunction({
    name: name,
    data: data || {}
  }).then(function (res) {
    const body = (res && res.result) || {}
    if (body.ok === false) {
      const err = new Error(body.message || '云函数调用失败')
      err.code = body.code || 'CLOUD_ERROR'
      throw err
    }
    return body.data
  })
}

function db() {
  return wx.cloud.database()
}

module.exports = {
  isEnabled: isEnabled,
  init: init,
  call: call,
  db: db
}
