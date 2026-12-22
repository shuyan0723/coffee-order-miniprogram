Component({
  properties: {
    drink: {
      type: Object,
      value: {}
    },
    favorited: {
      type: Boolean,
      value: false
    }
  },

  methods: {
    onTap() {
      this.triggerEvent('open', { id: this.data.drink.id })
    },

    onFavorite(event) {
      const id = event.currentTarget.dataset.id
      this.triggerEvent('favorite', { id })
    }
  }
})
